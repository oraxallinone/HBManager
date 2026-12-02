using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HBManager.Models;
using Newtonsoft.Json.Linq;

namespace HBManager.Service
{
    /// <summary>
    /// Adapter for the community Indian Stock Market API (NSE/BSE, no API key).
    /// Tries the public host first; falls back to Yahoo (same upstream the community API uses)
    /// when the hosted deployment is unavailable.
    /// </summary>
    public class IndianStockMarketProvider
    {
        public const string ProviderName = "Indian Stock Market API";
        public const string Freshness = "Yahoo-backed NSE/BSE quotes; delayed when markets move";
        public const string RemoteBaseUrl = "https://nse-api-ruby.vercel.app";

        private static readonly HttpClient Http = CreateClient();
        private static readonly Regex StockIdPattern = new Regex(@"^[A-Z0-9][A-Z0-9.&-]{0,31}$", RegexOptions.Compiled);

        private readonly YahooFinanceStockProvider _yahoo;

        public IndianStockMarketProvider()
            : this(new YahooFinanceStockProvider())
        {
        }

        public IndianStockMarketProvider(YahooFinanceStockProvider yahoo)
        {
            _yahoo = yahoo ?? throw new ArgumentNullException(nameof(yahoo));
        }

        private static HttpClient CreateClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(18);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "HBManager/1.0 (IndianStockMarket)");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            return client;
        }

        public async Task<bool> IsHealthyAsync()
        {
            try
            {
                var json = await GetRemoteJsonAsync(RemoteBaseUrl + "/").ConfigureAwait(false);
                if (json != null && string.Equals(json.Value<string>("status"), "operational", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            catch
            {
                // fall through to Yahoo health
            }

            return await _yahoo.IsHealthyAsync().ConfigureAwait(false);
        }

        public async Task<StockSearchResponse> SearchAsync(string query)
        {
            var cleaned = (query ?? string.Empty).Trim();
            if (cleaned.Length < 1)
            {
                throw new ArgumentException("Enter a company name or stock symbol.");
            }

            if (cleaned.Length > 64)
            {
                throw new ArgumentException("Search query is too long.");
            }

            StockSearchResponse remote = null;
            try
            {
                remote = await SearchRemoteAsync(cleaned).ConfigureAwait(false);
            }
            catch
            {
                remote = null;
            }

            if (remote != null && remote.Results != null && remote.Results.Count > 0)
            {
                await EnrichListingsAsync(remote.Results).ConfigureAwait(false);
                return remote;
            }

            var hits = await _yahoo.SearchQuotesAsync(cleaned).ConfigureAwait(false);
            var grouped = GroupHits(hits);
            await EnrichListingsAsync(grouped).ConfigureAwait(false);

            return new StockSearchResponse
            {
                Query = cleaned,
                Provider = ProviderName + " (Yahoo fallback)",
                Freshness = Freshness,
                Results = grouped
            };
        }

        public async Task<IndianStockMarketDetailResponse> GetDetailsAsync(string stockId, string exchange)
        {
            var id = NormalizeStockId(stockId);
            var ex = NormalizeExchange(exchange);
            var suffix = ex == "BSE" ? ".BO" : ".NS";
            var ticker = id + suffix;

            IndianStockMarketDetailResponse remote = null;
            try
            {
                remote = await GetRemoteDetailsAsync(ticker, id, ex).ConfigureAwait(false);
            }
            catch
            {
                remote = null;
            }

            if (remote != null)
            {
                return remote;
            }

            return await GetYahooDetailsAsync(id, ex).ConfigureAwait(false);
        }

        private async Task<StockSearchResponse> SearchRemoteAsync(string query)
        {
            var url = RemoteBaseUrl + "/search?q=" + Uri.EscapeDataString(query);
            var json = await GetRemoteJsonAsync(url).ConfigureAwait(false);
            if (json == null)
            {
                return null;
            }

            if (!string.Equals(json.Value<string>("status"), "success", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var results = new List<StockSearchResult>();
            var arr = json["results"] as JArray;
            if (arr == null)
            {
                return null;
            }

            foreach (var item in arr)
            {
                var symbol = NormalizeBaseSymbol(item.Value<string>("symbol"));
                if (string.IsNullOrWhiteSpace(symbol) || !StockIdPattern.IsMatch(symbol))
                {
                    continue;
                }

                var name = FirstNonEmpty(item.Value<string>("company_name"), symbol);
                results.Add(new StockSearchResult
                {
                    Id = symbol,
                    CompanyName = name,
                    ListingStatus = "Checking NSE and BSE…",
                    Exchanges = new StockExchangeMap
                    {
                        NSE = new StockExchangeListing
                        {
                            Symbol = symbol,
                            ListedName = name,
                            ProviderSymbol = symbol + ".NS"
                        },
                        BSE = new StockExchangeListing
                        {
                            Symbol = symbol,
                            ListedName = name,
                            ProviderSymbol = symbol + ".BO"
                        }
                    }
                });
            }

            return new StockSearchResponse
            {
                Query = query,
                Provider = ProviderName,
                Freshness = Freshness,
                Results = results
                    .GroupBy(r => r.Id, StringComparer.OrdinalIgnoreCase)
                    .Select(g => g.First())
                    .Take(20)
                    .ToList()
            };
        }

        private async Task EnrichListingsAsync(IList<StockSearchResult> results)
        {
            if (results == null || results.Count == 0)
            {
                return;
            }

            var tasks = results.Take(10).Select(async result =>
            {
                var nseTask = VerifyExchangeAsync(result.Id, "NSE");
                var bseTask = VerifyExchangeAsync(result.Id, "BSE");
                await Task.WhenAll(nseTask, bseTask).ConfigureAwait(false);

                var nseOk = await nseTask.ConfigureAwait(false);
                var bseOk = await bseTask.ConfigureAwait(false);

                result.Exchanges.NSE.Listed = nseOk;
                result.Exchanges.NSE.Verified = nseOk;
                result.Exchanges.NSE.Symbol = result.Id;
                result.Exchanges.NSE.ProviderSymbol = result.Id + ".NS";
                if (string.IsNullOrWhiteSpace(result.Exchanges.NSE.ListedName))
                {
                    result.Exchanges.NSE.ListedName = result.CompanyName;
                }

                result.Exchanges.BSE.Listed = bseOk;
                result.Exchanges.BSE.Verified = bseOk;
                result.Exchanges.BSE.Symbol = result.Id;
                result.Exchanges.BSE.ProviderSymbol = result.Id + ".BO";
                if (string.IsNullOrWhiteSpace(result.Exchanges.BSE.ListedName))
                {
                    result.Exchanges.BSE.ListedName = result.CompanyName;
                }

                result.ListingStatus = BuildListingStatus(result);
            });

            await Task.WhenAll(tasks).ConfigureAwait(false);
        }

        private async Task<bool> VerifyExchangeAsync(string baseSymbol, string exchange)
        {
            try
            {
                var suffix = exchange == "BSE" ? ".BO" : ".NS";
                var remoteUrl = RemoteBaseUrl + "/stock?symbol=" + Uri.EscapeDataString(baseSymbol + suffix) + "&res=num";
                var remote = await GetRemoteJsonAsync(remoteUrl).ConfigureAwait(false);
                if (remote != null && string.Equals(remote.Value<string>("status"), "success", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            catch
            {
                // fall through
            }

            return await _yahoo.VerifyListingAsync(baseSymbol, exchange).ConfigureAwait(false);
        }

        private async Task<IndianStockMarketDetailResponse> GetRemoteDetailsAsync(string ticker, string id, string exchange)
        {
            var url = RemoteBaseUrl + "/stock?symbol=" + Uri.EscapeDataString(ticker) + "&res=num";
            var json = await GetRemoteJsonAsync(url).ConfigureAwait(false);
            if (json == null || !string.Equals(json.Value<string>("status"), "success", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var data = json["data"] as JObject;
            if (data == null)
            {
                return null;
            }

            var alt = json["alternate_exchange"] as JObject;
            return new IndianStockMarketDetailResponse
            {
                Id = id,
                Symbol = FirstNonEmpty(json.Value<string>("symbol"), id),
                Exchange = FirstNonEmpty(json.Value<string>("exchange"), exchange),
                Ticker = FirstNonEmpty(json.Value<string>("ticker"), ticker),
                CompanyName = FirstNonEmpty(data.Value<string>("company_name"), id),
                Provider = ProviderName,
                Freshness = Freshness,
                SourceMode = "remote",
                Currency = FirstNonEmpty(data.Value<string>("currency"), "INR"),
                DataTimestamp = FirstNonEmpty(data.Value<string>("timestamp"), data.Value<string>("last_update")),
                LatestPrice = GetDecimal(data, "last_price"),
                Change = GetDecimal(data, "change"),
                ChangePercent = GetDecimal(data, "percent_change"),
                PreviousClose = GetDecimal(data, "previous_close"),
                Open = GetDecimal(data, "open"),
                High = GetDecimal(data, "day_high"),
                Low = GetDecimal(data, "day_low"),
                Close = GetDecimal(data, "last_price"),
                YearHigh = GetDecimal(data, "year_high"),
                YearLow = GetDecimal(data, "year_low"),
                Volume = GetLong(data, "volume"),
                MarketCap = GetDecimal(data, "market_cap"),
                PeRatio = GetDecimal(data, "pe_ratio"),
                DividendYield = GetDecimal(data, "dividend_yield"),
                BookValue = GetDecimal(data, "book_value"),
                EarningsPerShare = GetDecimal(data, "earnings_per_share"),
                Sector = data.Value<string>("sector"),
                Industry = data.Value<string>("industry"),
                VerifiedLink = "/stock?symbol=" + ticker + "&res=num",
                AlternateExchange = alt == null ? null : FirstNonEmpty(alt.Value<string>("exchange")),
                AlternateTicker = alt == null ? null : FirstNonEmpty(alt.Value<string>("ticker")),
                AlternateApiUrl = alt == null ? null : FirstNonEmpty(alt.Value<string>("api_url")),
                Disclaimer = "Informational only. Not investment advice. Verify before any buy/sell decision."
            };
        }

        private async Task<IndianStockMarketDetailResponse> GetYahooDetailsAsync(string id, string exchange)
        {
            var details = await _yahoo.GetDetailsAsync(id, exchange, null).ConfigureAwait(false);
            if (details == null)
            {
                throw new InvalidOperationException("No data found for " + id + " on " + exchange + ".");
            }

            StockFundamentalsResponse fundamentals = null;
            try
            {
                fundamentals = await _yahoo.GetFundamentalsAsync(id, exchange, details.CompanyName).ConfigureAwait(false);
            }
            catch
            {
                fundamentals = null;
            }

            var ticker = id + (exchange == "BSE" ? ".BO" : ".NS");
            var altExchange = exchange == "BSE" ? "NSE" : "BSE";
            var altTicker = id + (altExchange == "BSE" ? ".BO" : ".NS");

            return new IndianStockMarketDetailResponse
            {
                Id = id,
                Symbol = id,
                Exchange = exchange,
                Ticker = ticker,
                CompanyName = details.CompanyName,
                Provider = ProviderName + " (Yahoo fallback)",
                Freshness = Freshness,
                SourceMode = "yahoo-fallback",
                Currency = details.Currency ?? "INR",
                DataTimestamp = details.DataTimestamp,
                LatestPrice = details.LatestPrice,
                Change = details.Change,
                ChangePercent = details.ChangePercent,
                PreviousClose = details.PreviousClose,
                Open = details.Open,
                High = details.High,
                Low = details.Low,
                Close = details.Close,
                Volume = details.Volume,
                YearHigh = fundamentals != null && fundamentals.Trading != null ? fundamentals.Trading.FiftyTwoWeekHigh : null,
                YearLow = fundamentals != null && fundamentals.Trading != null ? fundamentals.Trading.FiftyTwoWeekLow : null,
                MarketCap = fundamentals != null && fundamentals.Valuation != null ? fundamentals.Valuation.MarketCap : null,
                PeRatio = fundamentals != null && fundamentals.Valuation != null ? fundamentals.Valuation.TrailingPE : null,
                DividendYield = fundamentals != null && fundamentals.Dividends != null ? fundamentals.Dividends.DividendYield : null,
                BookValue = fundamentals != null && fundamentals.Valuation != null ? fundamentals.Valuation.BookValue : null,
                EarningsPerShare = fundamentals != null && fundamentals.Valuation != null ? fundamentals.Valuation.TrailingEps : null,
                Sector = fundamentals != null && fundamentals.Profile != null ? fundamentals.Profile.Sector : null,
                Industry = fundamentals != null && fundamentals.Profile != null ? fundamentals.Profile.Industry : null,
                VerifiedLink = "/stock?symbol=" + ticker + "&res=num",
                AlternateExchange = altExchange,
                AlternateTicker = altTicker,
                AlternateApiUrl = "/stock?symbol=" + altTicker,
                Disclaimer = "Informational only. Not investment advice. Public Indian Stock Market API host was unavailable; used Yahoo fallback (same upstream)."
            };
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

            return map.Values
                .OrderByDescending(r => (r.Exchanges.NSE.Listed ? 1 : 0) + (r.Exchanges.BSE.Listed ? 1 : 0))
                .ThenBy(r => r.CompanyName, StringComparer.OrdinalIgnoreCase)
                .Take(20)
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

        private async Task<JObject> GetRemoteJsonAsync(string url)
        {
            using (var response = await Http.GetAsync(url).ConfigureAwait(false))
            {
                if (!response.IsSuccessStatusCode)
                {
                    return null;
                }

                var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(text))
                {
                    return null;
                }

                return JObject.Parse(text);
            }
        }

        private static string NormalizeStockId(string stockId)
        {
            var value = NormalizeBaseSymbol(stockId);
            if (string.IsNullOrWhiteSpace(value) || !StockIdPattern.IsMatch(value))
            {
                throw new ArgumentException("Invalid stock identifier.");
            }

            return value;
        }

        private static string NormalizeBaseSymbol(string symbol)
        {
            var value = (symbol ?? string.Empty).Trim().ToUpperInvariant();
            if (value.EndsWith(".NS", StringComparison.OrdinalIgnoreCase) || value.EndsWith(".BO", StringComparison.OrdinalIgnoreCase))
            {
                value = value.Substring(0, value.Length - 3);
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

        private static string FirstNonEmpty(params string[] values)
        {
            foreach (var value in values)
            {
                if (!string.IsNullOrWhiteSpace(value))
                {
                    return value.Trim();
                }
            }

            return null;
        }

        private static decimal? GetDecimal(JObject obj, string property)
        {
            if (obj == null || obj[property] == null || obj[property].Type == JTokenType.Null)
            {
                return null;
            }

            if (obj[property].Type == JTokenType.Object)
            {
                return GetDecimal(obj[property] as JObject, "value");
            }

            var raw = obj[property].ToString();
            if (string.Equals(raw, "N/A", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            decimal value;
            if (decimal.TryParse(raw, NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static long? GetLong(JObject obj, string property)
        {
            var dec = GetDecimal(obj, property);
            if (!dec.HasValue)
            {
                return null;
            }

            try
            {
                return Convert.ToInt64(Math.Truncate(dec.Value));
            }
            catch
            {
                return null;
            }
        }
    }
}
