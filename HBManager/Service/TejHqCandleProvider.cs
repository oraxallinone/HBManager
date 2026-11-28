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
    /// TejHQ open (keyless) end-of-day OHLCV for NSE/BSE.
    /// https://api.tejhq.dev/v1/ohlcv/{exchange}/{symbol}
    /// </summary>
    public class TejHqCandleProvider
    {
        public const string ProviderName = "TejHQ (open EOD)";
        public const string Freshness = "End-of-day (typically available next morning IST)";

        private static readonly HttpClient Http = CreateClient();

        private static HttpClient CreateClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(25);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; HBManager/1.0)");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            return client;
        }

        public async Task<IList<StockCandle>> GetDailyCandlesAsync(string symbol, string exchange, DateTime from, DateTime to)
        {
            var ex = (exchange ?? "NSE").Trim().ToLowerInvariant();
            if (ex != "nse" && ex != "bse")
            {
                throw new ArgumentException("Exchange must be NSE or BSE.");
            }

            var ticker = (symbol ?? string.Empty).Trim().ToUpperInvariant()
                .Replace(".NS", string.Empty)
                .Replace(".BO", string.Empty);

            if (string.IsNullOrWhiteSpace(ticker))
            {
                return new List<StockCandle>();
            }

            // Open endpoint returns at most ~250 rows; page if needed.
            var candles = new List<StockCandle>();
            var cursorFrom = from.Date;
            var finalTo = to.Date;
            var guard = 0;

            while (cursorFrom <= finalTo && guard < 8)
            {
                guard++;
                var url = string.Format(
                    CultureInfo.InvariantCulture,
                    "https://api.tejhq.dev/v1/ohlcv/{0}/{1}?from={2:yyyy-MM-dd}&to={3:yyyy-MM-dd}",
                    ex,
                    Uri.EscapeDataString(ticker),
                    cursorFrom,
                    finalTo);

                var json = await GetJsonAsync(url).ConfigureAwait(false);
                if (json == null)
                {
                    break;
                }

                var data = json["data"] as JArray;
                if (data == null || data.Count == 0)
                {
                    break;
                }

                DateTime? lastDate = null;
                foreach (var row in data)
                {
                    var dateText = row.Value<string>("date");
                    DateTime date;
                    if (!DateTime.TryParseExact(dateText, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
                    {
                        continue;
                    }

                    var open = GetDecimal(row, "open");
                    var high = GetDecimal(row, "high");
                    var low = GetDecimal(row, "low");
                    var close = GetDecimal(row, "close");
                    if (!open.HasValue || !high.HasValue || !low.HasValue || !close.HasValue)
                    {
                        continue;
                    }

                    candles.Add(new StockCandle
                    {
                        Timestamp = date.ToString("yyyy-MM-dd'T'00:00:00'Z'"),
                        Open = open.Value,
                        High = high.Value,
                        Low = low.Value,
                        Close = close.Value,
                        Volume = GetLong(row, "volume")
                    });

                    lastDate = date;
                }

                if (!lastDate.HasValue || data.Count < 250)
                {
                    break;
                }

                cursorFrom = lastDate.Value.Date.AddDays(1);
            }

            return candles;
        }

        public async Task<string> GetTradingDateAsync()
        {
            var json = await GetJsonAsync("https://api.tejhq.dev/v1/status").ConfigureAwait(false);
            return json == null ? null : json.Value<string>("trading_date");
        }

        public async Task<IList<StockCorporateAction>> GetCorporateActionsAsync(string symbol)
        {
            var ticker = (symbol ?? string.Empty).Trim().ToUpperInvariant()
                .Replace(".NS", string.Empty)
                .Replace(".BO", string.Empty);

            if (string.IsNullOrWhiteSpace(ticker))
            {
                return new List<StockCorporateAction>();
            }

            var json = await GetJsonAsync("https://api.tejhq.dev/v1/actions/" + Uri.EscapeDataString(ticker)).ConfigureAwait(false);
            var data = json == null ? null : json["data"] as JArray;
            if (data == null || data.Count == 0)
            {
                return new List<StockCorporateAction>();
            }

            var actions = new List<StockCorporateAction>();
            foreach (var row in data.Take(12))
            {
                actions.Add(new StockCorporateAction
                {
                    Exchange = row.Value<string>("exchange"),
                    Type = row.Value<string>("type"),
                    ExDate = row.Value<string>("ex_date"),
                    RecordDate = row.Value<string>("record_date"),
                    CashAmount = GetDecimal(row, "cash_amount"),
                    Subject = row.Value<string>("raw_subject") ?? row.Value<string>("company")
                });
            }

            return actions;
        }

        public async Task<bool> IsHealthyAsync()
        {
            try
            {
                var tradingDate = await GetTradingDateAsync().ConfigureAwait(false);
                return !string.IsNullOrWhiteSpace(tradingDate);
            }
            catch
            {
                return false;
            }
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

        private static decimal? GetDecimal(JToken row, string property)
        {
            if (row == null || row[property] == null || row[property].Type == JTokenType.Null)
            {
                return null;
            }

            decimal value;
            if (decimal.TryParse(row[property].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }

        private static long? GetLong(JToken row, string property)
        {
            if (row == null || row[property] == null || row[property].Type == JTokenType.Null)
            {
                return null;
            }

            long value;
            if (long.TryParse(row[property].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value))
            {
                return value;
            }

            return null;
        }
    }
}
