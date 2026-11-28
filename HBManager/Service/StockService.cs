using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HBManager.Models;

namespace HBManager.Service
{
    public class StockService : IStockService
    {
        private static readonly ConcurrentDictionary<string, CacheEntry> Cache = new ConcurrentDictionary<string, CacheEntry>(StringComparer.OrdinalIgnoreCase);
        private static readonly ConcurrentDictionary<string, byte> InFlight = new ConcurrentDictionary<string, byte>(StringComparer.OrdinalIgnoreCase);
        private static readonly Regex StockIdPattern = new Regex(@"^[A-Z0-9][A-Z0-9.&-]{0,31}$", RegexOptions.Compiled);

        private readonly YahooFinanceStockProvider _yahoo;
        private readonly TejHqCandleProvider _tej;
        private readonly DownstoxFundamentalsProvider _downstox;
        private readonly GrowwCandleProvider _groww;

        public StockService()
            : this(new YahooFinanceStockProvider(), new TejHqCandleProvider(), new DownstoxFundamentalsProvider(), new GrowwCandleProvider())
        {
        }

        public StockService(YahooFinanceStockProvider yahoo, TejHqCandleProvider tej)
            : this(yahoo, tej, new DownstoxFundamentalsProvider(), new GrowwCandleProvider())
        {
        }

        public StockService(
            YahooFinanceStockProvider yahoo,
            TejHqCandleProvider tej,
            DownstoxFundamentalsProvider downstox,
            GrowwCandleProvider groww)
        {
            _yahoo = yahoo ?? throw new ArgumentNullException(nameof(yahoo));
            _tej = tej ?? throw new ArgumentNullException(nameof(tej));
            _downstox = downstox ?? throw new ArgumentNullException(nameof(downstox));
            _groww = groww ?? throw new ArgumentNullException(nameof(groww));
        }

        public async Task<StockSearchResponse> SearchAsync(string query)
        {
            var cleaned = NormalizeQuery(query);
            if (cleaned.Length < 1)
            {
                throw new ArgumentException("Enter a company name or stock symbol.");
            }

            if (cleaned.Length > 64)
            {
                throw new ArgumentException("Search query is too long.");
            }

            var cacheKey = "search:" + cleaned;
            StockSearchResponse cached;
            if (TryGetCache(cacheKey, out cached))
            {
                return cached;
            }

            EnsureNotInFlight(cacheKey);
            try
            {
                var hits = await _yahoo.SearchQuotesAsync(cleaned).ConfigureAwait(false);
                var grouped = GroupHits(hits);

                // Independent exchange verification for top candidates when only one side is present.
                var verifyTasks = grouped.Take(8).Select(async result =>
                {
                    await VerifyMissingExchangeAsync(result).ConfigureAwait(false);
                    result.ListingStatus = BuildListingStatus(result);
                });
                await Task.WhenAll(verifyTasks).ConfigureAwait(false);

                var response = new StockSearchResponse
                {
                    Query = cleaned,
                    Provider = YahooFinanceStockProvider.ProviderName,
                    Freshness = YahooFinanceStockProvider.Freshness,
                    Results = grouped
                };

                SetCache(cacheKey, response, TimeSpan.FromMinutes(5));
                return response;
            }
            finally
            {
                byte ignored;
                InFlight.TryRemove(cacheKey, out ignored);
            }
        }

        public async Task<StockSearchResult> GetListingAsync(string stockId)
        {
            var id = NormalizeStockId(stockId);
            var cacheKey = "listing:" + id;
            StockSearchResult cached;
            if (TryGetCache(cacheKey, out cached))
            {
                return cached;
            }

            var search = await SearchAsync(id).ConfigureAwait(false);
            var match = search.Results.FirstOrDefault(r => string.Equals(r.Id, id, StringComparison.OrdinalIgnoreCase))
                        ?? search.Results.FirstOrDefault();

            if (match == null)
            {
                match = new StockSearchResult
                {
                    Id = id,
                    CompanyName = id,
                    ListingStatus = "Listing could not be verified"
                };
                await VerifyMissingExchangeAsync(match).ConfigureAwait(false);
                match.ListingStatus = BuildListingStatus(match);
            }

            SetCache(cacheKey, match, TimeSpan.FromMinutes(10));
            return match;
        }

        public async Task<StockDetailsResponse> GetDetailsAsync(string stockId, string exchange)
        {
            var id = NormalizeStockId(stockId);
            var ex = NormalizeExchange(exchange);
            var cacheKey = "details:v2:" + id + ":" + ex;
            StockDetailsResponse cached;
            if (TryGetCache(cacheKey, out cached))
            {
                return cached;
            }

            EnsureNotInFlight(cacheKey);
            try
            {
                var listing = await GetListingAsync(id).ConfigureAwait(false);
                EnsureExchangeListed(listing, ex);

                var companyName = listing.CompanyName;

                // Prefer Downstox live quote — matched TradingView for NTPC (320.25, +2.25, +0.71%).
                StockDetailsResponse details = null;
                try
                {
                    details = await _downstox.GetQuoteDetailsAsync(id, ex, companyName).ConfigureAwait(false);
                }
                catch (InvalidOperationException)
                {
                    throw;
                }
                catch
                {
                    details = null;
                }

                if (details == null)
                {
                    details = await _yahoo.GetDetailsAsync(id, ex, companyName).ConfigureAwait(false);
                }

                if (details == null)
                {
                    var to = DateTime.UtcNow.Date;
                    var from = to.AddDays(-14);
                    var candles = await _groww.GetDailyCandlesAsync(id, ex, from, to).ConfigureAwait(false);
                    var latest = ValidateAndSort(candles).LastOrDefault();
                    if (latest == null)
                    {
                        throw new InvalidOperationException("Stock data provider is temporarily unavailable.");
                    }

                    details = new StockDetailsResponse
                    {
                        Id = id,
                        CompanyName = companyName,
                        Exchange = ex,
                        Symbol = id,
                        Provider = GrowwCandleProvider.ProviderName,
                        Freshness = GrowwCandleProvider.Freshness,
                        Currency = "INR",
                        DataTimestamp = latest.Timestamp,
                        LatestPrice = latest.Close,
                        PreviousClose = null,
                        Open = latest.Open,
                        High = latest.High,
                        Low = latest.Low,
                        Close = latest.Close,
                        Volume = latest.Volume
                    };
                }

                SetCache(cacheKey, details, TimeSpan.FromMinutes(2));
                return details;
            }
            finally
            {
                byte ignored;
                InFlight.TryRemove(cacheKey, out ignored);
            }
        }

        public async Task<StockCandleResponse> GetCandlesAsync(string stockId, string exchange, string interval, string from, string to)
        {
            var id = NormalizeStockId(stockId);
            var ex = NormalizeExchange(exchange);
            var normalizedInterval = NormalizeInterval(interval);
            DateTime fromDate;
            DateTime toDate;
            ResolveDateRange(normalizedInterval, from, to, out fromDate, out toDate);

            // v3 cache: Groww NSE cash candles (Yahoo/TejHQ history disagreed with live NSE prices).
            var cacheKey = string.Format(
                CultureInfo.InvariantCulture,
                "candles:v3:{0}:{1}:{2}:{3:yyyyMMdd}:{4:yyyyMMdd}",
                id,
                ex,
                normalizedInterval,
                fromDate,
                toDate);

            StockCandleResponse cached;
            if (TryGetCache(cacheKey, out cached))
            {
                return cached;
            }

            EnsureNotInFlight(cacheKey);
            try
            {
                var listing = await GetListingAsync(id).ConfigureAwait(false);
                EnsureExchangeListed(listing, ex);

                IList<StockCandle> daily;
                string provider = GrowwCandleProvider.ProviderName;
                string freshness = GrowwCandleProvider.Freshness;

                try
                {
                    daily = await _groww.GetDailyCandlesAsync(id, ex, fromDate, toDate).ConfigureAwait(false);
                }
                catch (InvalidOperationException)
                {
                    throw;
                }
                catch
                {
                    daily = new List<StockCandle>();
                }

                // Fallbacks only if Groww returns nothing.
                if (daily == null || daily.Count == 0)
                {
                    try
                    {
                        daily = await _yahoo.GetCandlesAsync(id, ex, fromDate, toDate).ConfigureAwait(false);
                        provider = YahooFinanceStockProvider.ProviderName + " (fallback)";
                        freshness = YahooFinanceStockProvider.Freshness + " — verify against broker quotes";
                    }
                    catch (InvalidOperationException)
                    {
                        throw;
                    }
                    catch
                    {
                        daily = new List<StockCandle>();
                    }
                }

                if (daily == null || daily.Count == 0)
                {
                    try
                    {
                        daily = await _tej.GetDailyCandlesAsync(id, ex, fromDate, toDate).ConfigureAwait(false);
                        provider = TejHqCandleProvider.ProviderName + " (fallback)";
                        freshness = TejHqCandleProvider.Freshness + " — raw EOD; may disagree with live quotes";
                    }
                    catch (InvalidOperationException)
                    {
                        throw;
                    }
                    catch
                    {
                        daily = new List<StockCandle>();
                    }
                }

                var validated = ValidateAndSort(daily ?? new List<StockCandle>());
                validated = FilterByDate(validated, fromDate, toDate);

                IList<StockCandle> output = validated;
                if (normalizedInterval == "1w")
                {
                    output = Aggregate(validated, AggregatePeriod.Week);
                }
                else if (normalizedInterval == "1mo")
                {
                    output = Aggregate(validated, AggregatePeriod.Month);
                }

                var response = new StockCandleResponse
                {
                    CompanyName = listing.CompanyName,
                    Symbol = id,
                    Exchange = ex,
                    Interval = normalizedInterval,
                    Provider = provider,
                    Freshness = freshness,
                    DataTimestamp = DateTime.UtcNow.ToString("o"),
                    Candles = output.ToList()
                };

                SetCache(cacheKey, response, TimeSpan.FromHours(6));
                return response;
            }
            finally
            {
                byte ignored;
                InFlight.TryRemove(cacheKey, out ignored);
            }
        }

        public async Task<StockFundamentalsResponse> GetFundamentalsAsync(string stockId, string exchange)
        {
            var id = NormalizeStockId(stockId);
            var ex = NormalizeExchange(exchange);
            var cacheKey = "fundamentals:" + id + ":" + ex;
            StockFundamentalsResponse cached;
            if (TryGetCache(cacheKey, out cached))
            {
                return cached;
            }

            EnsureNotInFlight(cacheKey);
            try
            {
                var listing = await GetListingAsync(id).ConfigureAwait(false);
                EnsureExchangeListed(listing, ex);

                // Prefer Downstox (free, keyless, reliable for Indian ratios). Yahoo crumb auth is fragile in-app.
                StockFundamentalsResponse fundamentals = null;
                try
                {
                    fundamentals = await _downstox.GetFundamentalsAsync(id, ex, listing.CompanyName).ConfigureAwait(false);
                }
                catch (InvalidOperationException)
                {
                    throw;
                }
                catch
                {
                    fundamentals = null;
                }

                if (fundamentals == null)
                {
                    try
                    {
                        fundamentals = await _yahoo.GetFundamentalsAsync(id, ex, listing.CompanyName).ConfigureAwait(false);
                    }
                    catch (InvalidOperationException)
                    {
                        throw;
                    }
                    catch
                    {
                        fundamentals = null;
                    }
                }

                if (fundamentals == null)
                {
                    throw new InvalidOperationException("Company research data is temporarily unavailable.");
                }

                try
                {
                    var actions = await _tej.GetCorporateActionsAsync(id).ConfigureAwait(false);
                    fundamentals.CorporateActions = (actions ?? new List<StockCorporateAction>()).ToList();
                }
                catch
                {
                    fundamentals.CorporateActions = new List<StockCorporateAction>();
                }

                SetCache(cacheKey, fundamentals, TimeSpan.FromMinutes(30));
                return fundamentals;
            }
            finally
            {
                byte ignored;
                InFlight.TryRemove(cacheKey, out ignored);
            }
        }

        public async Task<StockProviderStatus> GetProviderStatusAsync()
        {
            var searchHealthy = await _yahoo.IsHealthyAsync().ConfigureAwait(false);
            var candleHealthy = await _groww.IsHealthyAsync().ConfigureAwait(false);
            var fundamentalsHealthy = await _downstox.IsHealthyAsync().ConfigureAwait(false);
            string tradingDate = null;
            try
            {
                tradingDate = await _tej.GetTradingDateAsync().ConfigureAwait(false);
            }
            catch
            {
                // ignore
            }

            return new StockProviderStatus
            {
                SearchProvider = YahooFinanceStockProvider.ProviderName,
                CandleProvider = TejHqCandleProvider.ProviderName,
                Freshness = "Search: Yahoo. Candles: Groww NSE cash. Fundamentals: Downstox.",
                SearchHealthy = searchHealthy,
                CandleHealthy = candleHealthy && fundamentalsHealthy,
                CandleTradingDate = tradingDate,
                CheckedAtUtc = DateTime.UtcNow,
                Message = searchHealthy && candleHealthy && fundamentalsHealthy
                    ? "Providers reachable."
                    : "One or more providers are unavailable."
            };
        }

        private async Task VerifyMissingExchangeAsync(StockSearchResult result)
        {
            if (result == null || string.IsNullOrWhiteSpace(result.Id))
            {
                return;
            }

            if (!result.Exchanges.NSE.Listed)
            {
                try
                {
                    if (await _yahoo.VerifyListingAsync(result.Id, "NSE").ConfigureAwait(false))
                    {
                        result.Exchanges.NSE.Listed = true;
                        result.Exchanges.NSE.Verified = true;
                        result.Exchanges.NSE.Symbol = result.Id;
                        result.Exchanges.NSE.ProviderSymbol = result.Id + ".NS";
                        if (string.IsNullOrWhiteSpace(result.Exchanges.NSE.ListedName))
                        {
                            result.Exchanges.NSE.ListedName = result.CompanyName;
                        }
                    }
                }
                catch
                {
                    // leave unverified
                }
            }
            else
            {
                result.Exchanges.NSE.Verified = true;
            }

            if (!result.Exchanges.BSE.Listed)
            {
                try
                {
                    if (await _yahoo.VerifyListingAsync(result.Id, "BSE").ConfigureAwait(false))
                    {
                        result.Exchanges.BSE.Listed = true;
                        result.Exchanges.BSE.Verified = true;
                        result.Exchanges.BSE.Symbol = result.Id;
                        result.Exchanges.BSE.ProviderSymbol = result.Id + ".BO";
                        if (string.IsNullOrWhiteSpace(result.Exchanges.BSE.ListedName))
                        {
                            result.Exchanges.BSE.ListedName = result.CompanyName;
                        }
                    }
                }
                catch
                {
                    // leave unverified
                }
            }
            else
            {
                result.Exchanges.BSE.Verified = true;
            }
        }

        private static List<StockSearchResult> GroupHits(IList<YahooQuoteHit> hits)
        {
            var map = new Dictionary<string, StockSearchResult>(StringComparer.OrdinalIgnoreCase);
            foreach (var hit in hits ?? Enumerable.Empty<YahooQuoteHit>())
            {
                if (hit == null || string.IsNullOrWhiteSpace(hit.BaseSymbol))
                {
                    continue;
                }

                StockSearchResult result;
                if (!map.TryGetValue(hit.BaseSymbol, out result))
                {
                    result = new StockSearchResult
                    {
                        Id = hit.BaseSymbol,
                        CompanyName = hit.ListedName
                    };
                    map[hit.BaseSymbol] = result;
                }

                if (string.IsNullOrWhiteSpace(result.CompanyName))
                {
                    result.CompanyName = hit.ListedName;
                }

                if (string.Equals(hit.Exchange, "NSE", StringComparison.OrdinalIgnoreCase))
                {
                    result.Exchanges.NSE.Listed = true;
                    result.Exchanges.NSE.Verified = true;
                    result.Exchanges.NSE.Symbol = hit.BaseSymbol;
                    result.Exchanges.NSE.ListedName = hit.ListedName;
                    result.Exchanges.NSE.ProviderSymbol = hit.ProviderSymbol;
                }
                else if (string.Equals(hit.Exchange, "BSE", StringComparison.OrdinalIgnoreCase))
                {
                    result.Exchanges.BSE.Listed = true;
                    result.Exchanges.BSE.Verified = true;
                    result.Exchanges.BSE.Symbol = hit.BaseSymbol;
                    result.Exchanges.BSE.ListedName = hit.ListedName;
                    result.Exchanges.BSE.ProviderSymbol = hit.ProviderSymbol;
                }
            }

            foreach (var result in map.Values)
            {
                result.ListingStatus = BuildListingStatus(result);
            }

            return map.Values
                .OrderByDescending(r => (r.Exchanges.NSE.Listed ? 1 : 0) + (r.Exchanges.BSE.Listed ? 1 : 0))
                .ThenBy(r => r.CompanyName, StringComparer.OrdinalIgnoreCase)
                .ToList();
        }

        private static string BuildListingStatus(StockSearchResult result)
        {
            var nse = result.Exchanges.NSE.Listed;
            var bse = result.Exchanges.BSE.Listed;
            if (nse && bse)
            {
                return "Listed on NSE & BSE";
            }

            if (nse)
            {
                return "Listed on NSE";
            }

            if (bse)
            {
                return "Listed on BSE";
            }

            return "Listing could not be verified";
        }

        private static void EnsureExchangeListed(StockSearchResult listing, string exchange)
        {
            var side = string.Equals(exchange, "BSE", StringComparison.OrdinalIgnoreCase)
                ? listing.Exchanges.BSE
                : listing.Exchanges.NSE;

            if (side == null || !side.Listed)
            {
                throw new InvalidOperationException("Listing could not be verified for " + exchange + ".");
            }
        }

        private static string NormalizeQuery(string query)
        {
            return (query ?? string.Empty).Trim();
        }

        private static string NormalizeStockId(string stockId)
        {
            var value = (stockId ?? string.Empty).Trim().ToUpperInvariant();
            if (value.EndsWith(".NS", StringComparison.OrdinalIgnoreCase) || value.EndsWith(".BO", StringComparison.OrdinalIgnoreCase))
            {
                value = value.Substring(0, value.Length - 3);
            }

            if (string.IsNullOrWhiteSpace(value) || !StockIdPattern.IsMatch(value))
            {
                throw new ArgumentException("Invalid stock identifier.");
            }

            return value;
        }

        private static string NormalizeExchange(string exchange)
        {
            var value = (exchange ?? string.Empty).Trim().ToUpperInvariant();
            if (value != "NSE" && value != "BSE")
            {
                throw new ArgumentException("Exchange must be NSE or BSE.");
            }

            return value;
        }

        private static string NormalizeInterval(string interval)
        {
            var value = (interval ?? "1d").Trim().ToLowerInvariant();
            if (value == "1d" || value == "daily" || value == "day")
            {
                return "1d";
            }

            if (value == "1w" || value == "1wk" || value == "weekly" || value == "week")
            {
                return "1w";
            }

            if (value == "1mo" || value == "1m" || value == "monthly" || value == "month")
            {
                return "1mo";
            }

            throw new ArgumentException("Unsupported interval. Use 1d, 1w, or 1mo.");
        }

        private static void ResolveDateRange(string interval, string from, string to, out DateTime fromDate, out DateTime toDate)
        {
            toDate = DateTime.UtcNow.Date;
            if (!string.IsNullOrWhiteSpace(to))
            {
                if (!DateTime.TryParseExact(to.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out toDate))
                {
                    throw new ArgumentException("Invalid 'to' date. Use yyyy-MM-dd.");
                }
            }

            if (!string.IsNullOrWhiteSpace(from))
            {
                if (!DateTime.TryParseExact(from.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out fromDate))
                {
                    throw new ArgumentException("Invalid 'from' date. Use yyyy-MM-dd.");
                }
            }
            else
            {
                switch (interval)
                {
                    case "1w":
                        fromDate = toDate.AddYears(-2);
                        break;
                    case "1mo":
                        fromDate = toDate.AddYears(-5);
                        break;
                    default:
                        fromDate = toDate.AddMonths(-6);
                        break;
                }
            }

            if (fromDate > toDate)
            {
                throw new ArgumentException("'from' date must be on or before 'to' date.");
            }

            if ((toDate - fromDate).TotalDays > 3700)
            {
                throw new ArgumentException("Date range is too large.");
            }
        }

        private static string MapYahooRange(DateTime fromDate, DateTime toDate)
        {
            var days = (toDate - fromDate).TotalDays;
            if (days <= 7)
            {
                return "5d";
            }

            if (days <= 35)
            {
                return "1mo";
            }

            if (days <= 100)
            {
                return "3mo";
            }

            if (days <= 200)
            {
                return "6mo";
            }

            if (days <= 400)
            {
                return "1y";
            }

            if (days <= 800)
            {
                return "2y";
            }

            return "5y";
        }

        private static List<StockCandle> ValidateAndSort(IEnumerable<StockCandle> candles)
        {
            var map = new Dictionary<string, StockCandle>(StringComparer.Ordinal);
            foreach (var candle in candles ?? Enumerable.Empty<StockCandle>())
            {
                if (candle == null || string.IsNullOrWhiteSpace(candle.Timestamp))
                {
                    continue;
                }

                DateTime parsed;
                if (!DateTime.TryParse(candle.Timestamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out parsed)
                    && !DateTime.TryParseExact(candle.Timestamp, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed))
                {
                    continue;
                }

                if (candle.High < candle.Low)
                {
                    continue;
                }

                if (candle.High < candle.Open || candle.High < candle.Close)
                {
                    continue;
                }

                if (candle.Low > candle.Open || candle.Low > candle.Close)
                {
                    continue;
                }

                var key = parsed.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'");
                candle.Timestamp = key;
                map[key] = candle;
            }

            return map.Values.OrderBy(c => c.Timestamp, StringComparer.Ordinal).ToList();
        }

        private static List<StockCandle> FilterByDate(IEnumerable<StockCandle> candles, DateTime fromDate, DateTime toDate)
        {
            return candles
                .Where(c =>
                {
                    DateTime parsed;
                    if (!DateTime.TryParse(c.Timestamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out parsed))
                    {
                        return false;
                    }

                    var day = parsed.Date;
                    return day >= fromDate.Date && day <= toDate.Date;
                })
                .ToList();
        }

        private enum AggregatePeriod
        {
            Week,
            Month
        }

        private static List<StockCandle> Aggregate(IList<StockCandle> daily, AggregatePeriod period)
        {
            var groups = new SortedDictionary<string, List<StockCandle>>(StringComparer.Ordinal);
            foreach (var candle in daily)
            {
                DateTime parsed;
                if (!DateTime.TryParse(candle.Timestamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out parsed))
                {
                    continue;
                }

                string key;
                if (period == AggregatePeriod.Week)
                {
                    var diff = CultureInfo.InvariantCulture.Calendar.GetDayOfWeek(parsed) - DayOfWeek.Monday;
                    if (diff < 0)
                    {
                        diff += 7;
                    }

                    var weekStart = parsed.Date.AddDays(-diff);
                    key = weekStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                }
                else
                {
                    key = new DateTime(parsed.Year, parsed.Month, 1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                }

                List<StockCandle> bucket;
                if (!groups.TryGetValue(key, out bucket))
                {
                    bucket = new List<StockCandle>();
                    groups[key] = bucket;
                }

                bucket.Add(candle);
            }

            var aggregated = new List<StockCandle>();
            foreach (var pair in groups)
            {
                var bucket = pair.Value.OrderBy(c => c.Timestamp, StringComparer.Ordinal).ToList();
                if (bucket.Count == 0)
                {
                    continue;
                }

                long? volumeSum = null;
                foreach (var item in bucket)
                {
                    if (!item.Volume.HasValue)
                    {
                        continue;
                    }

                    volumeSum = (volumeSum ?? 0) + item.Volume.Value;
                }

                aggregated.Add(new StockCandle
                {
                    Timestamp = pair.Key + "T00:00:00Z",
                    Open = bucket.First().Open,
                    High = bucket.Max(c => c.High),
                    Low = bucket.Min(c => c.Low),
                    Close = bucket.Last().Close,
                    Volume = volumeSum
                });
            }

            return aggregated;
        }

        private static void EnsureNotInFlight(string cacheKey)
        {
            if (!InFlight.TryAdd(cacheKey, 0))
            {
                throw new InvalidOperationException("A matching request is already loading. Please wait.");
            }
        }

        private static bool TryGetCache<T>(string key, out T value)
        {
            CacheEntry entry;
            if (Cache.TryGetValue(key, out entry) && entry.ExpiresUtc > DateTime.UtcNow && entry.Value is T)
            {
                value = (T)entry.Value;
                return true;
            }

            value = default(T);
            return false;
        }

        private static void SetCache(string key, object value, TimeSpan ttl)
        {
            Cache[key] = new CacheEntry
            {
                Value = value,
                ExpiresUtc = DateTime.UtcNow.Add(ttl)
            };
        }

        private sealed class CacheEntry
        {
            public object Value { get; set; }
            public DateTime ExpiresUtc { get; set; }
        }
    }
}
