# Stock feature — provider notes

## Chosen providers

| Role | Provider | Auth | Freshness |
|---|---|---|---|
| Search + NSE/BSE listing verification + quote snapshot | Yahoo Finance public search/chart endpoints | None | Delayed / near real-time when available |
| Historical OHLCV candles (primary) | Groww public chart API | None | Matches live NSE cash OHLC |
| Historical OHLCV candles (fallback) | Yahoo chart, then TejHQ EOD | None / keyless | Observed incorrect vs NSE live for some symbols — fallback only |
| Company research / fundamentals (primary) | [Downstox](https://downstox.com/api-docs) `/api/stocks/{symbol}` | None | Research snapshot |

### NTPC NSE bake-off vs TradingView (ground truth)

Reference from TradingView screenshot: **NTPC NSE**, price **320.25**, change **+2.25 (+0.71%)**, monthly volume label **157.74M**.

| API | Latest price / change | Candle history | Verdict |
|---|---|---|---|
| **Groww chart** | Close **320.25** on 26-Nov-2026 | 2022→now daily; Nov volume sum **157.74M** | **USE for candles** — exact match |
| **Downstox** `/api/stocks/NTPC` | **320.25**, prev **318**, **+0.71%** | Snapshot only | **USE for live quote + fundamentals** — exact match |
| Yahoo chart | meta 320.25; latest hist close often null; prevClose mismatched | Mixed / unreliable latest bar | Fallback only |
| TejHQ open OHLCV | Latest published EOD **318** (25-Nov); missing same-day bar | EOD lag | Fallback only |

Groww candle endpoint:
`GET https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/{SYMBOL}?startTimeInMillis=...&endTimeInMillis=...&intervalInMinutes=1440`

Candle payload: `[epochSec, open, high, low, close, volume]`.

Provider access is proxied through `StockService` / provider adapters on the server. No provider secrets are embedded in browser code.

## Endpoints used

### Yahoo Finance (search / verify / details)

- Search: `GET https://query1.finance.yahoo.com/v1/finance/search?q={query}`
- Chart/meta: `GET https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}.NS|.BO?interval=1d&range=...`

Indian equities are recognized from `.NS` / `.BO` suffixes or Yahoo exchange codes `NSI` / `BSE`. Listing on the other exchange is verified independently via a short chart request when search only returned one side.

### TejHQ (candles)

- OHLCV: `GET https://api.tejhq.dev/v1/ohlcv/{nse|bse}/{symbol}?from=yyyy-MM-dd&to=yyyy-MM-dd`
- Status: `GET https://api.tejhq.dev/v1/status`

TejHQ open OHLCV is unadjusted bhavcopy-style EOD data. Coverage (as documented by TejHQ): NSE from 2010-01-04; BSE from 2024-07-08. Open calls are rate-limited (TejHQ documents ~120/minute/IP for keyless use). Max ~250 rows per call; the service pages when needed.

Name→symbol resolve on TejHQ (`/v1/resolve`) is not used (paid/retail). Search stays on Yahoo.

## Application endpoints

| UI need | MVC action |
|---|---|
| Search | `GET /Stock/Search?q=` |
| Listing | `GET /Stock/Listing?stockId=` |
| Details | `GET /Stock/Details?stockId=&exchange=` |
| Candles | `GET /Stock/Candles?stockId=&exchange=&interval=&from=&to=` |
| Company research / fundamentals | `GET /Stock/Fundamentals?stockId=&exchange=` |
| Provider status | `GET /Stock/ProviderStatus` |
| Page | `GET /Stock/StockIndex` |
| Indian Market API page | `GET /Stock/IndianMarket` |
| ISM search | `GET /Stock/IsmSearch?q=` |
| ISM details | `GET /Stock/IsmDetails?stockId=&exchange=` |
| ISM provider status | `GET /Stock/IsmProviderStatus` |

### Fundamentals source (recommended free API)

**Primary: [Downstox public API](https://downstox.com/api-docs)**  
`GET https://downstox.com/api/stocks/{SYMBOL}`

Why it is the best free fit for this app:
- No API key, no cookie/crumb, no signup
- Built for Indian stocks (NSE symbols)
- Returns PE, ROE, ROCE, dividend yield, book value, P/B, market cap, sector, indices, peers, live quote
- Stable JSON suitable for server-side proxying
- Documented OpenAPI at `https://downstox.com/openapi.json`

**Fallback:** Yahoo Finance `quoteSummary` (requires crumb+cookie; often fails behind ASP.NET HttpClient with Unauthorized/Invalid Crumb).

**Corporate actions:** TejHQ `/v1/actions/{symbol}` (keyless).

Displayed sections: company overview, price snapshot, valuation, profitability/quality (incl. ROCE + F-Score), growth, financial health, dividends, trading, peers, analyst (when Yahoo fallback supplies it), corporate actions.

This is decision-support data only — the UI does not issue buy/sell recommendations.

### Other free options evaluated

| API | Verdict |
|---|---|
| Downstox `/api/stocks/{symbol}` | **Use** — best keyless fundamentals for India |
| TejHQ open OHLCV | Excellent for candles/EOD, not full fundamentals |
| Yahoo quoteSummary | Rich when crumb works; brittle auth in-app |
| Indian Stock Market API (`nse-api-ruby.vercel.app`) | Dedicated page at `/Stock/IndianMarket`. Public host often disabled; app falls back to Yahoo (same upstream). No API key. |
| Screener.in via API.SH | Not fully free (credits/key) |
| Tapetide | Requires bearer auth |

## Caching

- Search: ~5 minutes
- Listing: ~10 minutes
- Details: ~2 minutes
- Daily candles: ~6 hours

Duplicate in-flight identical requests are rejected with a wait message.

## Limitations (honest UX)

- Free data is not guaranteed: uptime, rate limits, and schema can change.
- Candles are end-of-day; intraday intervals are not offered.
- Weekly/monthly charts are aggregated from daily candles.
- Do not treat delayed Yahoo quotes as live trading prices.
- TejHQ terms: personal use of open data; check [TejHQ data terms](https://tejhq.dev/data-terms) before commercial redistribution.
- Yahoo Finance unofficial endpoints have no SLA and may throttle (HTTP 429).

## Replacement

Swap provider classes behind `IStockService` without changing the Stock UI contracts in `Models/StockModels.cs`.
