using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using HBManager.Models;
using Newtonsoft.Json.Linq;

namespace HBManager.Service
{
    /// <summary>
    /// Free Yahoo Finance endpoints used for Indian equity search and quote snapshots.
    /// Data may be delayed; no API key is required.
    /// </summary>
    public class YahooFinanceStockProvider
    {
        public const string ProviderName = "Yahoo Finance (free)";
        public const string Freshness = "Delayed / near real-time when available";

        private static readonly HttpClient Http = CreateClient();
        private static readonly CookieContainer CookieJar = new CookieContainer();
        private static readonly HttpClient AuthedHttp = CreateAuthedClient();
        private static readonly SemaphoreSlim CrumbLock = new SemaphoreSlim(1, 1);
        private static string _crumb;
        private static DateTime _crumbExpiresUtc = DateTime.MinValue;

        private static HttpClient CreateClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(20);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; HBManager/1.0)");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            return client;
        }

        private static HttpClient CreateAuthedClient()
        {
            var handler = new HttpClientHandler
            {
                CookieContainer = CookieJar,
                UseCookies = true,
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
            };
            var client = new HttpClient(handler);
            client.Timeout = TimeSpan.FromSeconds(25);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json,text/plain,*/*");
            return client;
        }

        public async Task<IList<YahooQuoteHit>> SearchQuotesAsync(string query)
        {
            var url = "https://query1.finance.yahoo.com/v1/finance/search?q="
                      + Uri.EscapeDataString(query)
                      + "&quotesCount=25&newsCount=0&listsCount=0&enableFuzzyQuery=false";

            var json = await GetJsonAsync(url).ConfigureAwait(false);
            var hits = new List<YahooQuoteHit>();
            if (json == null)
            {
                return hits;
            }

            var quotes = json["quotes"] as JArray;
            if (quotes == null)
            {
                return hits;
            }

            foreach (var quote in quotes)
            {
                var symbol = (quote.Value<string>("symbol") ?? string.Empty).Trim().ToUpperInvariant();
                var exchange = (quote.Value<string>("exchange") ?? string.Empty).Trim().ToUpperInvariant();
                var quoteType = (quote.Value<string>("quoteType") ?? string.Empty).Trim().ToUpperInvariant();
                var name = FirstNonEmpty(
                    quote.Value<string>("longname"),
                    quote.Value<string>("shortname"),
                    symbol);

                if (string.IsNullOrWhiteSpace(symbol) || quoteType != "EQUITY")
                {
                    continue;
                }

                string mappedExchange;
                string baseSymbol;
                if (!TryMapIndianEquity(symbol, exchange, out mappedExchange, out baseSymbol))
                {
                    continue;
                }

                hits.Add(new YahooQuoteHit
                {
                    BaseSymbol = baseSymbol,
                    Exchange = mappedExchange,
                    ProviderSymbol = symbol,
                    ListedName = name,
                    ExchangeRaw = exchange
                });
            }

            return hits;
        }

        public async Task<bool> VerifyListingAsync(string baseSymbol, string exchange)
        {
            var yahooSymbol = ToYahooSymbol(baseSymbol, exchange);
            var chart = await GetChartAsync(yahooSymbol, "1d", "5d").ConfigureAwait(false);
            return chart != null && chart["chart"]?["result"] is JArray results && results.Count > 0;
        }

        public async Task<StockDetailsResponse> GetDetailsAsync(string baseSymbol, string exchange, string companyName)
        {
            var yahooSymbol = ToYahooSymbol(baseSymbol, exchange);
            var chart = await GetChartAsync(yahooSymbol, "1d", "5d").ConfigureAwait(false);
            if (chart == null)
            {
                return null;
            }

            var result = chart["chart"]?["result"]?[0] as JObject;
            if (result == null)
            {
                return null;
            }

            var meta = result["meta"] as JObject;
            if (meta == null)
            {
                return null;
            }

            decimal? latest = GetDecimal(meta, "regularMarketPrice");
            decimal? previous = GetDecimal(meta, "chartPreviousClose") ?? GetDecimal(meta, "previousClose");
            decimal? change = null;
            decimal? changePercent = GetDecimal(meta, "regularMarketChangePercent");
            if (latest.HasValue && previous.HasValue)
            {
                change = latest.Value - previous.Value;
                if (!changePercent.HasValue && previous.Value != 0)
                {
                    changePercent = Math.Round((change.Value / previous.Value) * 100m, 4);
                }
            }

            long? marketTime = meta.Value<long?>("regularMarketTime");
            string timestamp = marketTime.HasValue
                ? DateTimeOffset.FromUnixTimeSeconds(marketTime.Value).UtcDateTime.ToString("o")
                : DateTime.UtcNow.ToString("o");

            var quote = result["indicators"]?["quote"]?[0] as JObject;
            var closes = quote?["close"] as JArray;
            var opens = quote?["open"] as JArray;
            var highs = quote?["high"] as JArray;
            var lows = quote?["low"] as JArray;
            var volumes = quote?["volume"] as JArray;

            return new StockDetailsResponse
            {
                Id = baseSymbol,
                CompanyName = FirstNonEmpty(companyName, meta.Value<string>("longName"), meta.Value<string>("shortName"), baseSymbol),
                Exchange = exchange,
                Symbol = baseSymbol,
                Provider = ProviderName,
                Freshness = Freshness,
                Currency = FirstNonEmpty(meta.Value<string>("currency"), "INR"),
                DataTimestamp = timestamp,
                LatestPrice = latest,
                PreviousClose = previous,
                Change = change,
                ChangePercent = changePercent,
                Open = LastDecimal(opens),
                High = LastDecimal(highs),
                Low = LastDecimal(lows),
                Close = LastDecimal(closes) ?? latest,
                Volume = LastLong(volumes)
            };
        }

        public Task<IList<StockCandle>> GetCandlesAsync(string baseSymbol, string exchange, string range)
        {
            return GetCandlesAsync(baseSymbol, exchange, null, null, range);
        }

        public async Task<IList<StockCandle>> GetCandlesAsync(string baseSymbol, string exchange, DateTime? from, DateTime? to, string rangeFallback = null)
        {
            var yahooSymbol = ToYahooSymbol(baseSymbol, exchange);
            JObject chart;

            if (from.HasValue && to.HasValue)
            {
                // Inclusive end-of-day: push period2 to next day UTC so the last session is included.
                var period1 = new DateTimeOffset(from.Value.Date, TimeSpan.Zero).ToUnixTimeSeconds();
                var period2 = new DateTimeOffset(to.Value.Date.AddDays(1), TimeSpan.Zero).ToUnixTimeSeconds();
                chart = await GetChartByPeriodAsync(yahooSymbol, "1d", period1, period2).ConfigureAwait(false);
            }
            else
            {
                chart = await GetChartAsync(yahooSymbol, "1d", string.IsNullOrWhiteSpace(rangeFallback) ? "6mo" : rangeFallback).ConfigureAwait(false);
            }

            return ParseCandleChart(chart);
        }

        private static IList<StockCandle> ParseCandleChart(JObject chart)
        {
            if (chart == null)
            {
                return new List<StockCandle>();
            }

            var result = chart["chart"]?["result"]?[0] as JObject;
            if (result == null)
            {
                return new List<StockCandle>();
            }

            var timestamps = result["timestamp"] as JArray;
            var quote = result["indicators"]?["quote"]?[0] as JObject;
            if (timestamps == null || quote == null)
            {
                return new List<StockCandle>();
            }

            // Prefer adjclose when present so split/bonus-adjusted history matches broker charts.
            var adjCloses = result["indicators"]?["adjclose"]?[0]?["adjclose"] as JArray;
            var opens = quote["open"] as JArray;
            var highs = quote["high"] as JArray;
            var lows = quote["low"] as JArray;
            var closes = quote["close"] as JArray;
            var volumes = quote["volume"] as JArray;

            var istOffset = TimeSpan.FromHours(5.5);
            var candles = new List<StockCandle>();
            for (var i = 0; i < timestamps.Count; i++)
            {
                var open = GetArrayDecimal(opens, i);
                var high = GetArrayDecimal(highs, i);
                var low = GetArrayDecimal(lows, i);
                var close = GetArrayDecimal(closes, i);
                if (!open.HasValue || !high.HasValue || !low.HasValue || !close.HasValue)
                {
                    continue;
                }

                var unix = timestamps[i].Value<long?>();
                if (!unix.HasValue)
                {
                    continue;
                }

                // Align candle date to Indian trading day (IST), not UTC midnight shift.
                var tradeDate = DateTimeOffset.FromUnixTimeSeconds(unix.Value).ToOffset(istOffset).Date;

                // If Yahoo provides adjclose, scale OHLC so the series matches adjusted close continuity.
                var adjClose = GetArrayDecimal(adjCloses, i);
                if (adjClose.HasValue && close.Value != 0)
                {
                    var factor = adjClose.Value / close.Value;
                    open = Math.Round(open.Value * factor, 4);
                    high = Math.Round(high.Value * factor, 4);
                    low = Math.Round(low.Value * factor, 4);
                    close = Math.Round(adjClose.Value, 4);
                }

                candles.Add(new StockCandle
                {
                    Timestamp = tradeDate.ToString("yyyy-MM-dd'T'00:00:00'Z'"),
                    Open = open.Value,
                    High = high.Value,
                    Low = low.Value,
                    Close = close.Value,
                    Volume = GetArrayLong(volumes, i)
                });
            }

            return candles;
        }

        public async Task<bool> IsHealthyAsync()
        {
            try
            {
                var hits = await SearchQuotesAsync("RELIANCE").ConfigureAwait(false);
                return hits != null && hits.Any();
            }
            catch
            {
                return false;
            }
        }

        public async Task<StockFundamentalsResponse> GetFundamentalsAsync(string baseSymbol, string exchange, string companyName)
        {
            var yahooSymbol = ToYahooSymbol(baseSymbol, exchange);
            var result = await GetQuoteSummaryAsync(yahooSymbol, false).ConfigureAwait(false);
            if (result == null)
            {
                result = await GetQuoteSummaryAsync(yahooSymbol, true).ConfigureAwait(false);
            }

            if (result == null)
            {
                return null;
            }

            var profile = result["summaryProfile"] as JObject;
            var detail = result["summaryDetail"] as JObject;
            var stats = result["defaultKeyStatistics"] as JObject;
            var financial = result["financialData"] as JObject;
            var price = result["price"] as JObject;

            var response = new StockFundamentalsResponse
            {
                Id = baseSymbol,
                Symbol = baseSymbol,
                Exchange = exchange,
                CompanyName = FirstNonEmpty(
                    companyName,
                    GetString(price, "longName"),
                    GetString(price, "shortName"),
                    baseSymbol),
                Provider = ProviderName,
                Freshness = Freshness,
                DataTimestamp = DateTime.UtcNow.ToString("o"),
                Profile = new StockCompanyProfile
                {
                    Sector = GetString(profile, "sector"),
                    Industry = GetString(profile, "industry"),
                    Country = GetString(profile, "country"),
                    Website = GetString(profile, "website"),
                    City = GetString(profile, "city"),
                    FullTimeEmployees = GetLong(profile, "fullTimeEmployees"),
                    BusinessSummary = GetString(profile, "longBusinessSummary")
                },
                Valuation = new StockValuationMetrics
                {
                    MarketCap = GetRawDecimal(detail, "marketCap") ?? GetRawDecimal(price, "marketCap"),
                    EnterpriseValue = GetRawDecimal(stats, "enterpriseValue"),
                    TrailingPE = GetRawDecimal(detail, "trailingPE"),
                    ForwardPE = GetRawDecimal(detail, "forwardPE") ?? GetRawDecimal(stats, "forwardPE"),
                    PegRatio = GetRawDecimal(stats, "pegRatio"),
                    PriceToBook = GetRawDecimal(stats, "priceToBook"),
                    PriceToSales = GetRawDecimal(stats, "priceToSalesTrailing12Months"),
                    EnterpriseToRevenue = GetRawDecimal(stats, "enterpriseToRevenue"),
                    EnterpriseToEbitda = GetRawDecimal(stats, "enterpriseToEbitda"),
                    BookValue = GetRawDecimal(stats, "bookValue"),
                    TrailingEps = GetRawDecimal(stats, "trailingEps"),
                    ForwardEps = GetRawDecimal(stats, "forwardEps")
                },
                Profitability = new StockProfitabilityMetrics
                {
                    ProfitMargins = GetRawDecimal(financial, "profitMargins") ?? GetRawDecimal(stats, "profitMargins"),
                    OperatingMargins = GetRawDecimal(financial, "operatingMargins"),
                    GrossMargins = GetRawDecimal(financial, "grossMargins"),
                    ReturnOnEquity = GetRawDecimal(financial, "returnOnEquity"),
                    ReturnOnAssets = GetRawDecimal(financial, "returnOnAssets"),
                    Ebitda = GetRawDecimal(financial, "ebitda"),
                    NetIncomeToCommon = GetRawDecimal(stats, "netIncomeToCommon")
                },
                Growth = new StockGrowthMetrics
                {
                    RevenueGrowth = GetRawDecimal(financial, "revenueGrowth"),
                    EarningsGrowth = GetRawDecimal(financial, "earningsGrowth"),
                    EarningsQuarterlyGrowth = GetRawDecimal(stats, "earningsQuarterlyGrowth"),
                    RevenuePerShare = GetRawDecimal(financial, "revenuePerShare"),
                    TotalRevenue = GetRawDecimal(financial, "totalRevenue")
                },
                FinancialHealth = new StockFinancialHealthMetrics
                {
                    TotalCash = GetRawDecimal(financial, "totalCash"),
                    TotalDebt = GetRawDecimal(financial, "totalDebt"),
                    DebtToEquity = GetRawDecimal(financial, "debtToEquity"),
                    CurrentRatio = GetRawDecimal(financial, "currentRatio"),
                    QuickRatio = GetRawDecimal(financial, "quickRatio"),
                    FreeCashflow = GetRawDecimal(financial, "freeCashflow"),
                    OperatingCashflow = GetRawDecimal(financial, "operatingCashflow"),
                    TotalCashPerShare = GetRawDecimal(financial, "totalCashPerShare")
                },
                Dividends = new StockDividendMetrics
                {
                    DividendRate = GetRawDecimal(detail, "dividendRate"),
                    DividendYield = GetRawDecimal(detail, "dividendYield"),
                    PayoutRatio = GetRawDecimal(detail, "payoutRatio"),
                    FiveYearAvgDividendYield = GetRawDecimal(detail, "fiveYearAvgDividendYield"),
                    ExDividendDate = FormatUnixDate(detail?["exDividendDate"])
                },
                Trading = new StockTradingMetrics
                {
                    FiftyTwoWeekLow = GetRawDecimal(detail, "fiftyTwoWeekLow"),
                    FiftyTwoWeekHigh = GetRawDecimal(detail, "fiftyTwoWeekHigh"),
                    FiftyDayAverage = GetRawDecimal(detail, "fiftyDayAverage"),
                    TwoHundredDayAverage = GetRawDecimal(detail, "twoHundredDayAverage"),
                    Beta = GetRawDecimal(detail, "beta") ?? GetRawDecimal(stats, "beta"),
                    AverageVolume = GetRawLong(detail, "averageVolume"),
                    AverageVolume10Day = GetRawLong(detail, "averageVolume10days") ?? GetRawLong(detail, "averageDailyVolume10Day"),
                    SharesOutstanding = GetRawLong(stats, "sharesOutstanding"),
                    FloatShares = GetRawLong(stats, "floatShares"),
                    ShortRatio = GetRawDecimal(stats, "shortRatio"),
                    HeldPercentInsiders = GetRawDecimal(stats, "heldPercentInsiders"),
                    HeldPercentInstitutions = GetRawDecimal(stats, "heldPercentInstitutions")
                },
                Analyst = new StockAnalystSnapshot
                {
                    TargetHighPrice = GetRawDecimal(financial, "targetHighPrice"),
                    TargetLowPrice = GetRawDecimal(financial, "targetLowPrice"),
                    TargetMeanPrice = GetRawDecimal(financial, "targetMeanPrice"),
                    TargetMedianPrice = GetRawDecimal(financial, "targetMedianPrice"),
                    RecommendationMean = GetRawDecimal(financial, "recommendationMean"),
                    RecommendationKey = GetString(financial, "recommendationKey"),
                    NumberOfAnalystOpinions = (int?)GetRawLong(financial, "numberOfAnalystOpinions"),
                    Note = "Third-party analyst consensus from the data provider. Not a recommendation from this app."
                }
            };

            return response;
        }

        private async Task<JObject> GetQuoteSummaryAsync(string yahooSymbol, bool forceRefreshCrumb)
        {
            var crumb = await EnsureCrumbAsync(forceRefreshCrumb).ConfigureAwait(false);
            if (string.IsNullOrWhiteSpace(crumb))
            {
                return null;
            }

            var modules = "summaryProfile,summaryDetail,defaultKeyStatistics,financialData,price";
            var url = "https://query1.finance.yahoo.com/v10/finance/quoteSummary/"
                      + Uri.EscapeDataString(yahooSymbol)
                      + "?modules=" + Uri.EscapeDataString(modules)
                      + "&crumb=" + Uri.EscapeDataString(crumb);

            using (var response = await AuthedHttp.GetAsync(url).ConfigureAwait(false))
            {
                if ((int)response.StatusCode == 429)
                {
                    throw new InvalidOperationException("Too many requests. Please try again later.");
                }

                var body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(body))
                {
                    return null;
                }

                var json = JObject.Parse(body);
                if (json["finance"]?["error"] != null || json["quoteSummary"]?["error"] != null)
                {
                    return null;
                }

                return json["quoteSummary"]?["result"]?[0] as JObject;
            }
        }

        private static async Task<string> EnsureCrumbAsync(bool forceRefresh)
        {
            if (!forceRefresh && !string.IsNullOrWhiteSpace(_crumb) && _crumbExpiresUtc > DateTime.UtcNow)
            {
                return _crumb;
            }

            await CrumbLock.WaitAsync().ConfigureAwait(false);
            try
            {
                if (!forceRefresh && !string.IsNullOrWhiteSpace(_crumb) && _crumbExpiresUtc > DateTime.UtcNow)
                {
                    return _crumb;
                }

                using (var warm = await AuthedHttp.GetAsync("https://fc.yahoo.com").ConfigureAwait(false))
                {
                    // Cookie jar is populated as a side effect.
                    await warm.Content.ReadAsStringAsync().ConfigureAwait(false);
                }

                using (var crumbResponse = await AuthedHttp.GetAsync("https://query1.finance.yahoo.com/v1/test/getcrumb").ConfigureAwait(false))
                {
                    if (!crumbResponse.IsSuccessStatusCode)
                    {
                        _crumb = null;
                        return null;
                    }

                    var crumb = (await crumbResponse.Content.ReadAsStringAsync().ConfigureAwait(false) ?? string.Empty).Trim();
                    if (string.IsNullOrWhiteSpace(crumb) || crumb.IndexOf('<') >= 0)
                    {
                        _crumb = null;
                        return null;
                    }

                    _crumb = crumb;
                    _crumbExpiresUtc = DateTime.UtcNow.AddMinutes(25);
                    return _crumb;
                }
            }
            finally
            {
                CrumbLock.Release();
            }
        }

        private async Task<JObject> GetChartAsync(string yahooSymbol, string interval, string range)
        {
            var url = "https://query1.finance.yahoo.com/v8/finance/chart/"
                      + Uri.EscapeDataString(yahooSymbol)
                      + "?interval=" + Uri.EscapeDataString(interval)
                      + "&range=" + Uri.EscapeDataString(range)
                      + "&includePrePost=false&events=div%7Csplit";
            return await GetJsonAsync(url).ConfigureAwait(false);
        }

        private async Task<JObject> GetChartByPeriodAsync(string yahooSymbol, string interval, long period1, long period2)
        {
            var url = "https://query1.finance.yahoo.com/v8/finance/chart/"
                      + Uri.EscapeDataString(yahooSymbol)
                      + "?interval=" + Uri.EscapeDataString(interval)
                      + "&period1=" + period1.ToString(CultureInfo.InvariantCulture)
                      + "&period2=" + period2.ToString(CultureInfo.InvariantCulture)
                      + "&includePrePost=false&events=div%7Csplit";
            return await GetJsonAsync(url).ConfigureAwait(false);
        }

        private static async Task<JObject> GetJsonAsync(string url)
        {
            using (var response = await Http.GetAsync(url).ConfigureAwait(false))
            {
                if ((int)response.StatusCode == 429)
                {
                    throw new InvalidOperationException("Too many requests. Please try again later.");
                }

                if (!response.IsSuccessStatusCode)
                {
                    return null;
                }

                var body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(body))
                {
                    return null;
                }

                return JObject.Parse(body);
            }
        }

        public static string ToYahooSymbol(string baseSymbol, string exchange)
        {
            var symbol = (baseSymbol ?? string.Empty).Trim().ToUpperInvariant();
            if (symbol.EndsWith(".NS", StringComparison.OrdinalIgnoreCase) || symbol.EndsWith(".BO", StringComparison.OrdinalIgnoreCase))
            {
                return symbol;
            }

            return string.Equals(exchange, "BSE", StringComparison.OrdinalIgnoreCase)
                ? symbol + ".BO"
                : symbol + ".NS";
        }

        private static bool TryMapIndianEquity(string symbol, string exchange, out string mappedExchange, out string baseSymbol)
        {
            mappedExchange = null;
            baseSymbol = null;

            if (symbol.EndsWith(".NS", StringComparison.OrdinalIgnoreCase))
            {
                mappedExchange = "NSE";
                baseSymbol = symbol.Substring(0, symbol.Length - 3);
                return !string.IsNullOrWhiteSpace(baseSymbol);
            }

            if (symbol.EndsWith(".BO", StringComparison.OrdinalIgnoreCase))
            {
                mappedExchange = "BSE";
                baseSymbol = symbol.Substring(0, symbol.Length - 3);
                return !string.IsNullOrWhiteSpace(baseSymbol);
            }

            if (exchange == "NSI" || exchange == "NSE")
            {
                mappedExchange = "NSE";
                baseSymbol = symbol;
                return true;
            }

            if (exchange == "BSE")
            {
                mappedExchange = "BSE";
                baseSymbol = symbol;
                return true;
            }

            return false;
        }

        private static string FirstNonEmpty(params string[] values)
        {
            return values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v)) ?? string.Empty;
        }

        private static string GetString(JObject obj, string property)
        {
            if (obj == null || obj[property] == null || obj[property].Type == JTokenType.Null)
            {
                return null;
            }

            var value = obj.Value<string>(property);
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        }

        private static long? GetLong(JObject obj, string property)
        {
            if (obj == null || obj[property] == null || obj[property].Type == JTokenType.Null)
            {
                return null;
            }

            long value;
            if (long.TryParse(obj[property].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static decimal? GetRawDecimal(JObject obj, string property)
        {
            if (obj == null || obj[property] == null || obj[property].Type == JTokenType.Null)
            {
                return null;
            }

            var token = obj[property];
            var nested = token as JObject;
            if (nested != null && nested["raw"] != null && nested["raw"].Type != JTokenType.Null)
            {
                token = nested["raw"];
            }

            decimal value;
            if (decimal.TryParse(token.ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static long? GetRawLong(JObject obj, string property)
        {
            var asDecimal = GetRawDecimal(obj, property);
            if (!asDecimal.HasValue)
            {
                return null;
            }

            try
            {
                return Convert.ToInt64(asDecimal.Value);
            }
            catch
            {
                return null;
            }
        }

        private static string FormatUnixDate(JToken token)
        {
            if (token == null || token.Type == JTokenType.Null)
            {
                return null;
            }

            JToken raw = token;
            var asObj = token as JObject;
            if (asObj != null && asObj["raw"] != null)
            {
                raw = asObj["raw"];
            }

            long unix;
            if (!long.TryParse(raw.ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out unix))
            {
                return null;
            }

            return DateTimeOffset.FromUnixTimeSeconds(unix).UtcDateTime.ToString("yyyy-MM-dd");
        }

        private static decimal? GetDecimal(JObject obj, string property)
        {
            if (obj == null || obj[property] == null || obj[property].Type == JTokenType.Null)
            {
                return null;
            }

            decimal value;
            if (decimal.TryParse(obj[property].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static decimal? GetArrayDecimal(JArray array, int index)
        {
            if (array == null || index < 0 || index >= array.Count || array[index] == null || array[index].Type == JTokenType.Null)
            {
                return null;
            }

            decimal value;
            if (decimal.TryParse(array[index].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static long? GetArrayLong(JArray array, int index)
        {
            if (array == null || index < 0 || index >= array.Count || array[index] == null || array[index].Type == JTokenType.Null)
            {
                return null;
            }

            long value;
            if (long.TryParse(array[index].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static decimal? LastDecimal(JArray array)
        {
            if (array == null || array.Count == 0)
            {
                return null;
            }

            for (var i = array.Count - 1; i >= 0; i--)
            {
                var value = GetArrayDecimal(array, i);
                if (value.HasValue)
                {
                    return value;
                }
            }

            return null;
        }

        private static long? LastLong(JArray array)
        {
            if (array == null || array.Count == 0)
            {
                return null;
            }

            for (var i = array.Count - 1; i >= 0; i--)
            {
                var value = GetArrayLong(array, i);
                if (value.HasValue)
                {
                    return value;
                }
            }

            return null;
        }
    }

    public class YahooQuoteHit
    {
        public string BaseSymbol { get; set; }
        public string Exchange { get; set; }
        public string ProviderSymbol { get; set; }
        public string ListedName { get; set; }
        public string ExchangeRaw { get; set; }
    }
}
