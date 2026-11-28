using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Threading.Tasks;
using HBManager.Models;
using Newtonsoft.Json.Linq;

namespace HBManager.Service
{
    /// <summary>
    /// Groww public charting endpoint — free, no API key.
    /// Matches live NSE cash OHLC (Yahoo/TejHQ history was observed incorrect for several NSE names).
    /// GET https://groww.in/v1/api/charting_service/v2/chart/exchange/{NSE|BSE}/segment/CASH/{symbol}?startTimeInMillis=&amp;endTimeInMillis=&amp;intervalInMinutes=1440
    /// </summary>
    public class GrowwCandleProvider
    {
        public const string ProviderName = "Groww chart (NSE cash)";
        public const string Freshness = "Exchange-session OHLC via Groww public chart API (delayed)";

        private static readonly HttpClient Http = CreateClient();
        private static readonly TimeSpan IstOffset = TimeSpan.FromHours(5.5);

        private static HttpClient CreateClient()
        {
            var client = new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(25);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            return client;
        }

        public async Task<IList<StockCandle>> GetDailyCandlesAsync(string symbol, string exchange, DateTime from, DateTime to)
        {
            var ticker = (symbol ?? string.Empty).Trim().ToUpperInvariant()
                .Replace(".NS", string.Empty)
                .Replace(".BO", string.Empty);

            if (string.IsNullOrWhiteSpace(ticker))
            {
                return new List<StockCandle>();
            }

            var requestedExchange = string.Equals(exchange, "BSE", StringComparison.OrdinalIgnoreCase) ? "BSE" : "NSE";
            var candles = await FetchAsync(ticker, requestedExchange, from, to).ConfigureAwait(false);

            // Groww BSE chart often returns empty for ticker symbols; NSE cash series is the practical free feed.
            if ((candles == null || candles.Count == 0) && requestedExchange == "BSE")
            {
                candles = await FetchAsync(ticker, "NSE", from, to).ConfigureAwait(false);
            }

            return candles ?? new List<StockCandle>();
        }

        private static async Task<IList<StockCandle>> FetchAsync(string ticker, string exchange, DateTime from, DateTime to)
        {
            var start = new DateTimeOffset(from.Date, IstOffset).ToUnixTimeMilliseconds();
            // Include the full IST trading day for 'to'.
            var end = new DateTimeOffset(to.Date.AddHours(16), IstOffset).ToUnixTimeMilliseconds();

            var url = string.Format(
                CultureInfo.InvariantCulture,
                "https://groww.in/v1/api/charting_service/v2/chart/exchange/{0}/segment/CASH/{1}?startTimeInMillis={2}&endTimeInMillis={3}&intervalInMinutes=1440",
                exchange,
                Uri.EscapeDataString(ticker),
                start,
                end);

            using (var response = await Http.GetAsync(url).ConfigureAwait(false))
            {
                if ((int)response.StatusCode == 429)
                {
                    throw new InvalidOperationException("Too many requests. Please try again later.");
                }

                if (!response.IsSuccessStatusCode)
                {
                    return new List<StockCandle>();
                }

                var body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(body) || body[0] != '{')
                {
                    return new List<StockCandle>();
                }

                var json = JObject.Parse(body);
                var rows = json["candles"] as JArray;
                if (rows == null || rows.Count == 0)
                {
                    return new List<StockCandle>();
                }

                var candles = new List<StockCandle>();
                foreach (var row in rows)
                {
                    var arr = row as JArray;
                    if (arr == null || arr.Count < 5)
                    {
                        continue;
                    }

                    long unix;
                    if (!long.TryParse(arr[0].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out unix))
                    {
                        continue;
                    }

                    // Groww returns epoch seconds for daily bars.
                    if (unix > 1000000000000L)
                    {
                        unix = unix / 1000L;
                    }

                    decimal open, high, low, close;
                    if (!TryDecimal(arr[1], out open)
                        || !TryDecimal(arr[2], out high)
                        || !TryDecimal(arr[3], out low)
                        || !TryDecimal(arr[4], out close))
                    {
                        continue;
                    }

                    long? volume = null;
                    if (arr.Count > 5)
                    {
                        long vol;
                        if (long.TryParse(arr[5].ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out vol))
                        {
                            volume = vol;
                        }
                    }

                    var tradeDate = DateTimeOffset.FromUnixTimeSeconds(unix).ToOffset(IstOffset).Date;
                    candles.Add(new StockCandle
                    {
                        Timestamp = tradeDate.ToString("yyyy-MM-dd'T'00:00:00'Z'"),
                        Open = open,
                        High = high,
                        Low = low,
                        Close = close,
                        Volume = volume
                    });
                }

                return candles;
            }
        }

        public async Task<bool> IsHealthyAsync()
        {
            try
            {
                var to = DateTime.UtcNow.Date;
                var from = to.AddDays(-10);
                var candles = await GetDailyCandlesAsync("TCS", "NSE", from, to).ConfigureAwait(false);
                return candles != null && candles.Count > 0;
            }
            catch
            {
                return false;
            }
        }

        private static bool TryDecimal(JToken token, out decimal value)
        {
            value = 0m;
            if (token == null || token.Type == JTokenType.Null)
            {
                return false;
            }

            return decimal.TryParse(token.ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out value);
        }
    }
}
