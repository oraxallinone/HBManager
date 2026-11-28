using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using HBManager.Models;
using Newtonsoft.Json.Linq;

namespace HBManager.Service
{
    /// <summary>
    /// Downstox public stock endpoint — free, no API key, no cookie.
    /// GET https://downstox.com/api/stocks/{symbol}
    /// Best practical free source for Indian equity research snapshots (PE, ROE, ROCE, mcap, etc.).
    /// </summary>
    public class DownstoxFundamentalsProvider
    {
        public const string ProviderName = "Downstox (public)";
        public const string Freshness = "Research snapshot from free public API (cache-friendly; no SLA)";

        private static readonly HttpClient Http = CreateClient();

        private static HttpClient CreateClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(20);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; HBManager/1.0)");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            return client;
        }

        public async Task<StockDetailsResponse> GetQuoteDetailsAsync(string baseSymbol, string exchange, string companyName)
        {
            var stock = await FetchStockAsync(baseSymbol).ConfigureAwait(false);
            if (stock == null)
            {
                return null;
            }

            var live = stock["live"] as JObject;
            var fundamentals = stock["fundamentals"] as JObject;
            var ltp = GetDecimal(live, "ltp") ?? GetDecimal(fundamentals, "cmp");
            var previous = GetDecimal(live, "previousClose");
            decimal? change = null;
            decimal? changePercent = GetDecimal(live, "changePct");
            if (ltp.HasValue && previous.HasValue)
            {
                change = ltp.Value - previous.Value;
                if (!changePercent.HasValue && previous.Value != 0)
                {
                    changePercent = Math.Round((change.Value / previous.Value) * 100m, 4);
                }
            }

            return new StockDetailsResponse
            {
                Id = (baseSymbol ?? string.Empty).Trim().ToUpperInvariant(),
                CompanyName = FirstNonEmpty(GetString(stock, "name"), companyName, baseSymbol),
                Exchange = FirstNonEmpty(GetString(stock, "exchange"), exchange),
                Symbol = (baseSymbol ?? string.Empty).Trim().ToUpperInvariant(),
                Provider = ProviderName,
                Freshness = Freshness,
                Currency = "INR",
                DataTimestamp = FirstNonEmpty(GetString(live, "quotedAt"), GetString(fundamentals, "updatedAt"), DateTime.UtcNow.ToString("o")),
                LatestPrice = ltp,
                PreviousClose = previous,
                Change = change,
                ChangePercent = changePercent,
                Open = GetDecimal(live, "open"),
                High = GetDecimal(live, "high"),
                Low = GetDecimal(live, "low"),
                Close = ltp,
                Volume = GetLong(live, "volume")
            };
        }

        public async Task<StockFundamentalsResponse> GetFundamentalsAsync(string baseSymbol, string exchange, string companyName)
        {
            var stock = await FetchStockAsync(baseSymbol).ConfigureAwait(false);
            if (stock == null)
            {
                return null;
            }

            var ticker = (baseSymbol ?? string.Empty).Trim().ToUpperInvariant()
                .Replace(".NS", string.Empty)
                .Replace(".BO", string.Empty);

            var fundamentals = stock["fundamentals"] as JObject;
            var live = stock["live"] as JObject;
            var indices = stock["indices"] as JArray;
            var related = stock["related"] as JArray;

            // Downstox mcap is in ₹ crore → convert to rupees for compact INR formatting.
            var mcapCr = GetDecimal(fundamentals, "mcap");
            decimal? marketCapInr = mcapCr.HasValue ? mcapCr.Value * 10000000m : (decimal?)null;

            // Downstox percentages arrive as 16.7 for 16.7%; convert to ratios for UI helpers.
            var pe = GetDecimal(fundamentals, "pe");
            var cmp = GetDecimal(fundamentals, "cmp");
            var ltp = GetDecimal(live, "ltp") ?? cmp;

            var indexList = new List<string>();
            if (indices != null)
            {
                indexList.AddRange(indices.Select(t => t.ToString()).Where(s => !string.IsNullOrWhiteSpace(s)));
            }

            var peers = new List<StockPeerInfo>();
            if (related != null)
            {
                foreach (var row in related.Take(8))
                {
                    peers.Add(new StockPeerInfo
                    {
                        Symbol = row.Value<string>("symbol"),
                        Name = row.Value<string>("name")
                    });
                }
            }

            var summaryParts = new List<string>();
            if (indexList.Count > 0)
            {
                summaryParts.Add("Index membership: " + string.Join(", ", indexList) + ".");
            }

            var universe = GetString(fundamentals, "universe");
            if (!string.IsNullOrWhiteSpace(universe))
            {
                summaryParts.Add("Screening universe: " + universe + ".");
            }

            if (peers.Count > 0)
            {
                summaryParts.Add("Related sector peers are listed below for comparison.");
            }

            return new StockFundamentalsResponse
            {
                Id = ticker,
                Symbol = ticker,
                Exchange = FirstNonEmpty(GetString(stock, "exchange"), exchange),
                CompanyName = FirstNonEmpty(GetString(stock, "name"), companyName, ticker),
                Provider = ProviderName,
                Freshness = Freshness,
                DataTimestamp = FirstNonEmpty(
                    GetString(fundamentals, "updatedAt"),
                    GetString(live, "quotedAt"),
                    DateTime.UtcNow.ToString("o")),
                LastPrice = ltp,
                PreviousClose = GetDecimal(live, "previousClose"),
                ChangePercent = ToRatio(GetDecimal(live, "changePct")),
                Indices = indexList,
                Peers = peers,
                Profile = new StockCompanyProfile
                {
                    Sector = GetString(stock, "sector"),
                    Industry = null,
                    Country = "India",
                    Website = null,
                    City = null,
                    FullTimeEmployees = null,
                    BusinessSummary = summaryParts.Count == 0 ? null : string.Join(" ", summaryParts)
                },
                Valuation = new StockValuationMetrics
                {
                    MarketCap = marketCapInr,
                    TrailingPE = pe,
                    PriceToBook = GetDecimal(fundamentals, "priceToBook"),
                    BookValue = GetDecimal(fundamentals, "bookValue"),
                    TrailingEps = pe.HasValue && cmp.HasValue && pe.Value != 0
                        ? Math.Round(cmp.Value / pe.Value, 4)
                        : (decimal?)null
                },
                Profitability = new StockProfitabilityMetrics
                {
                    ReturnOnEquity = ToRatio(GetDecimal(fundamentals, "roe")),
                    ReturnOnCapitalEmployed = ToRatio(GetDecimal(fundamentals, "roce")),
                    QualityScore = GetDecimal(fundamentals, "fScore")
                },
                Growth = new StockGrowthMetrics(),
                FinancialHealth = new StockFinancialHealthMetrics(),
                Dividends = new StockDividendMetrics
                {
                    DividendYield = ToRatio(GetDecimal(fundamentals, "divYield"))
                },
                Trading = new StockTradingMetrics
                {
                    AverageVolume = GetLong(live, "volume")
                },
                Analyst = new StockAnalystSnapshot
                {
                    Note = "Downstox free endpoint focuses on valuation/quality ratios; analyst targets are not included."
                }
            };
        }

        private static async Task<JObject> FetchStockAsync(string baseSymbol)
        {
            var ticker = (baseSymbol ?? string.Empty).Trim().ToUpperInvariant()
                .Replace(".NS", string.Empty)
                .Replace(".BO", string.Empty);

            if (string.IsNullOrWhiteSpace(ticker))
            {
                return null;
            }

            var url = "https://downstox.com/api/stocks/" + Uri.EscapeDataString(ticker);
            using (var response = await Http.GetAsync(url).ConfigureAwait(false))
            {
                if ((int)response.StatusCode == 429)
                {
                    throw new InvalidOperationException("Too many requests. Please try again later.");
                }

                if (response.StatusCode == System.Net.HttpStatusCode.NotFound || !response.IsSuccessStatusCode)
                {
                    return null;
                }

                var body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(body) || body[0] != '{')
                {
                    return null;
                }

                var json = JObject.Parse(body);
                if (json.Value<bool?>("success") == false)
                {
                    return null;
                }

                return json["stock"] as JObject;
            }
        }

        public async Task<bool> IsHealthyAsync()
        {
            try
            {
                var data = await GetFundamentalsAsync("RELIANCE", "NSE", "Reliance").ConfigureAwait(false);
                return data != null && data.Valuation != null && data.Valuation.TrailingPE.HasValue;
            }
            catch
            {
                return false;
            }
        }

        private static decimal? ToRatio(decimal? percentValue)
        {
            return percentValue.HasValue ? percentValue.Value / 100m : (decimal?)null;
        }

        private static string FirstNonEmpty(params string[] values)
        {
            return values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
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

        private static long? GetLong(JObject obj, string property)
        {
            var asDecimal = GetDecimal(obj, property);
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
    }
}
