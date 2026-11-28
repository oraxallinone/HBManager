# StockController — Stock Search, Exchange Listing & Candlestick Chart Requirements

## 1. Objective

Add a new controller named **`StockController`** to the project. All stock-search, NSE/BSE listing verification, exchange selection, stock details, and candlestick-chart operations should be organized under this controller (or its associated service layer).

The feature should let a user search by a company/stock name and quickly determine whether that stock is listed on:

- **NSE (National Stock Exchange of India)**
- **BSE (Bombay Stock Exchange)**

If it is listed on one or both exchanges, show the exchange-specific listed name/symbol and let the user click the relevant exchange entry to open more information and a candlestick chart.

> **Data constraint:** Use free/public APIs only. Do not introduce a paid market-data API or require paid subscriptions for the core experience. Free endpoints may impose limits, be delayed, change, or become unavailable; handle this gracefully and document the chosen provider.

---

## 2. Main User Flow

### Step 1 — Initial page load

- Display a stock search page.
- Provide a search input for a company name, stock name, or symbol.
- The user enters a name (example: `Reliance`, `TCS`, `Infosys`, etc.).
- Trigger the search by Enter, a Search button, or optionally a debounced input.
- Avoid sending a request for every keystroke; use a debounce or explicit submit.
- Show a loading state while the search is running.

### Step 2 — Search and exchange-listing verification

When a user submits a stock search:

1. Send the search query to the free API/provider.
2. Retrieve matching companies/instruments.
3. Determine whether each match has an NSE listing, a BSE listing, or both.
4. Show results with clear exchange status:
   - **NSE Listed**
   - **BSE Listed**
   - **Listed on NSE & BSE**
   - **No confirmed listing found**
5. Display the exchange-specific information returned by the provider, including:
   - Listed/company name
   - Trading symbol
   - Exchange (NSE/BSE)
   - Any available unique identifier (ISIN, security code, or provider ID)
6. Do not label an instrument as listed unless the API data confirms the exchange. If the provider cannot verify it, show **Unknown / Could not verify** instead of treating it as unlisted.

### Step 3 — Exchange result cards / rows

For every matching stock, show a compact result card or row.

Suggested fields:

| Field | Description |
|---|---|
| Company name | Provider’s official/normalized name |
| Search match | The query or matched name/symbol |
| NSE status | Listed / Not confirmed |
| NSE symbol/name | NSE-specific result, if available |
| BSE status | Listed / Not confirmed |
| BSE symbol/name | BSE-specific result, if available |
| Optional identifier | ISIN, BSE scrip code, provider instrument ID |

When the company is listed on both exchanges, display two selectable exchange entries/buttons:

- **View NSE**
- **View BSE**

If only one exchange is confirmed, show only the verified exchange action.

### Step 4 — User selects NSE or BSE

Clicking an exchange entry opens a stock-detail view or expands the selected result.

The selection must preserve the exchange and the correct exchange-specific symbol/identifier. Do not silently use the NSE symbol to request BSE data, or vice versa.

### Step 5 — Stock details

Show the available stock information from the free API. Depending on provider coverage, this may include:

- Company / instrument name
- Exchange
- Trading symbol
- Current or latest available price
- Previous close
- Price change and percentage change
- Open, high, low, close
- Volume
- Timestamp / data date
- Currency (INR, when applicable)

Only render fields returned by the API. Hide missing values or mark them as unavailable rather than fabricating values.

### Step 6 — Candlestick chart

When an exchange is selected, request historical OHLC candle data from a free API and display a **candlestick chart**.

Chart requirements:

- Candle OHLC data (Open, High, Low, Close).
- Use candlesticks, not a basic line chart.
- Volume bars are desirable, preferably in a lower panel.
- Include a date/time axis and price axis.
- Show a tooltip on hover with:
  - Date/time
  - Open
  - High
  - Low
  - Close
  - Volume (if available)
- Clearly label the selected company, symbol, exchange, and interval.
- Show the data provider and whether data is delayed or end-of-day, if known.
- Handle empty data, API errors, and loading state.

### Step 7 — Chart controls

If the selected API supports the intervals, provide these controls:

- 1 Day / daily
- 1 Week (weekly aggregation, if supported or computed correctly from daily candles)
- 1 Month (monthly aggregation, if supported or computed correctly from daily candles)
- Optional intraday intervals (e.g. 5-minute, 15-minute, 1-hour) only if the free provider reliably supports them

Provide a date-range selector if the API allows historical ranges. Avoid promising intraday or real-time data when the selected free provider only supplies end-of-day data.

---

## 3. Controller Responsibilities

Create **`StockController`** to orchestrate the feature’s stock operations. Keep the controller thin; API calls, normalization, and provider-specific behavior should be isolated in services/helper classes where appropriate.

Suggested responsibilities:

- Receive and validate stock-search requests.
- Search by name or symbol.
- Normalize and return search results.
- Verify exchange listing status for NSE and BSE.
- Return exchange-specific stock details.
- Request OHLCV candle data.
- Return consistent responses to the frontend.
- Handle provider errors, rate limits, and missing data.

### Suggested operations / endpoints (adapt to this project's routing conventions)

| Operation | Suggested endpoint | Purpose |
|---|---|---|
| Search stocks | `GET /stocks/search?q={query}` | Search company name or symbol |
| Listing verification | `GET /stocks/{stockId}/listing` | Confirm NSE/BSE listing and exchange-specific symbols |
| Exchange-specific details | `GET /stocks/{stockId}/details?exchange=NSE` | Fetch details for selected exchange |
| Candles | `GET /stocks/{stockId}/candles?exchange=NSE&interval=1d&from=...&to=...` | Historical OHLCV data |
| Optional provider status | `GET /stocks/provider-status` | Diagnostic/provider health information |

Endpoint paths are illustrative. Use the project’s existing naming, routing, response, and error conventions.

---

## 4. Consistent Response Models

Normalize third-party provider data into project-owned response shapes. Do not let the frontend depend on a single provider’s raw response schema.

### Search result (example shape)

```json
{
  \"query\": \"Reliance\",
  \"results\": [
    {
      \"id\": \"stable-internal-or-provider-id\",
      \"companyName\": \"Reliance Industries Limited\",
      \"isin\": \"optional-isin\",
      \"exchanges\": {
        \"NSE\": {
          \"listed\": true,
          \"symbol\": \"RELIANCE\",
          \"listedName\": \"Reliance Industries Limited\"
        },
        \"BSE\": {
          \"listed\": true,
          \"symbol\": \"500325\",
          \"listedName\": \"Reliance Industries Limited\"
        }
      }
    }
  ]
}
```

The example is illustrative only. Values must come from the provider, not hard-coded data.

### Candle response (example shape)

```json
{
  \"companyName\": \"Reliance Industries Limited\",
  \"symbol\": \"RELIANCE\",
  \"exchange\": \"NSE\",
  \"interval\": \"1d\",
  \"provider\": \"provider-name\",
  \"dataTimestamp\": \"2026-01-01T00:00:00Z\",
  \"candles\": [
    {
      \"timestamp\": \"2026-01-01T00:00:00Z\",
      \"open\": 0,
      \"high\": 0,
      \"low\": 0,
      \"close\": 0,
      \"volume\": 0
    }
  ]
}
```

Use real returned candle values; the zeros above are placeholders for schema illustration only.

---

## 5. Free API / Provider Strategy

The application must use a free provider for the stock search/listing and chart-data experience.

### Provider evaluation checklist

Before integrating a provider, confirm:

- It supports Indian stocks.
- NSE and BSE coverage is adequate for the required search.
- It can identify the exchange and exchange-specific symbols.
- It supplies historical OHLC/candles (not only current prices).
- The API is genuinely free for the needed usage, and its limits are understood.
- Its terms allow the intended use.
- CORS/browser access is supported, or requests can safely be proxied through the backend.
- Its data freshness (real-time, delayed, or end-of-day) is documented.
- It does not require a secret key to be embedded in browser code.

### Candidate free data sources to evaluate (not a guarantee of availability)

- **TejHQ / Tej API:** documentation describes keyless/open endpoints for OHLCV and snapshots; the open data is primarily end-of-day. Check the current API documentation and exact endpoints/parameters before implementation.
- **Indian Stock Market API (community project):** advertises stock search and NSE/BSE symbols/prices using Yahoo Finance-backed data without an API key. Treat this as a community service, not a guaranteed production dependency; inspect uptime, limitations, licensing/terms, and supported historical candles.
- **Official exchange published reports/data:** NSE/BSE publish some free exchange information and end-of-day files. These can be useful for verification or fallback, but may not provide a stable, simple, public JSON search/chart endpoint for direct frontend use.

**Preferred approach:** Use one provider adapter for search/listing and one provider adapter for historical OHLCV. If one free provider reliably supplies both, it may be used for both. Keep provider access behind a backend service so the provider can be replaced without rewriting the UI.

Free-data caveat: “Free” does not mean guaranteed uptime, unlimited requests, real-time updates, or unrestricted redistribution.

---

## 6. Provider Adapter / Service Layer

Suggested separation (adapt to the existing project architecture):

- `StockController` — route/controller layer and request validation.
- `StockService` — application-level search, exchange verification, detail, and candle operations.
- `StockProvider` / provider adapter — external API integration and response parsing.
- `StockMapper` — maps provider payloads to consistent internal models.
- Optional cache — reduce duplicate API requests and protect against rate limits.

Do not place all provider URL construction, JSON parsing, matching logic, and chart transformation code directly inside `StockController`.

### Exchange verification and matching

- Prefer exact symbol matches where available.
- Use ISIN or another stable identifier to match the same company across exchanges when available.
- Do not rely on company-name similarity alone to assert that NSE and BSE records represent the same security.
- Normalize whitespace, punctuation, case, and common suffixes carefully for search matching, but retain the provider’s original display name.
- Avoid accidentally matching similarly named companies.
- Return multiple candidates when the search is ambiguous; let the user choose.
- Show a “not verified” state when provider data is incomplete.

---

## 7. Frontend / UI Requirements

### Search area

- Search input with placeholder such as **“Enter company name or stock symbol”**.
- Search button and Enter-to-search support.
- Loading indicator.
- Clear/reset search action.
- Validation for blank input.
- Friendly error message and Retry option.

### Results

- Results list with company names.
- Clearly distinguish NSE and BSE.
- Display the exchange symbol and exchange-listed name separately where they differ.
- Clickable exchange controls for confirmed listings.
- Keyboard accessibility and clear focus states.

### Stock detail and chart

- Selected company heading.
- Exchange badge/label.
- Symbol and latest data timestamp.
- Candlestick chart.
- Optional volume chart.
- Chart interval/range controls, only for supported data.
- Loading, no-history, error, and retry states.
- “Back to search/results” navigation.

---

## 8. Candlestick Data Validation

Validate candle data before charting:

- Timestamp must be parseable.
- OHLC values must be numeric.
- `high` must not be below `low`.
- `high` must be at least the open and close.
- `low` must be no greater than the open and close.
- Sort candles by timestamp ascending.
- Remove or handle duplicate timestamps.
- Missing volume should remain missing/null rather than becoming a fabricated zero unless provider semantics justify zero.
- Clearly handle market holidays and non-trading dates.

For weekly/monthly charts, aggregate daily candles correctly:

- Open = first candle's open
- High = maximum high
- Low = minimum low
- Close = last candle's close
- Volume = sum of available volumes

---

## 9. Reliability, Performance & Security

- Use request timeout(s).
- Handle HTTP errors, provider errors, malformed payloads, rate limits (429), and outages.
- Avoid leaking provider secrets; keep secret API keys server-side only.
- Never expose stack traces or raw internal error details to the UI.
- Prevent unbounded user-controlled API requests.
- Validate query length and exchange/interval/date inputs.
- Add reasonable caching:
  - Search results: short cache (configurable).
  - Stock details: short cache.
  - Daily candle history: longer cache, since it changes less frequently.
- Avoid sending repeated requests when the same symbol/exchange/interval/date range is already loading.
- Respect provider terms, rate limits, and attribution requirements.
- Use a fallback provider only if its data is mapped and validated consistently. Do not mix data from different sources in a single chart without identifying the source.

---

## 10. Suggested Statuses / User Messages

- `Searching…`
- `Checking NSE and BSE listings…`
- `Listed on NSE`
- `Listed on BSE`
- `Listed on NSE & BSE`
- `Listing could not be verified`
- `No matching stock found`
- `Loading stock details…`
- `Loading candlestick data…`
- `No historical candle data available for this range`
- `Stock data provider is temporarily unavailable`
- `Too many requests. Please try again later.`

---

## 11. Acceptance Criteria

The feature is complete when:

- [ ] `StockController` exists and is registered according to the project's controller/routing convention.
- [ ] The stock search page loads and allows searching by company name or symbol.
- [ ] Searching a valid stock returns candidate matches from a free API.
- [ ] NSE listing is independently confirmed and its listed name/symbol is shown when available.
- [ ] BSE listing is independently confirmed and its listed name/symbol is shown when available.
- [ ] Stocks listed on both exchanges show separate NSE and BSE actions.
- [ ] Selecting NSE uses the NSE-specific symbol/identifier.
- [ ] Selecting BSE uses the BSE-specific symbol/identifier.
- [ ] Selecting an exchange opens its detail/chart view.
- [ ] A real OHLC candle dataset from a free API is used for the candlestick chart.
- [ ] The chart shows OHLC and, when available, volume and timestamps.
- [ ] The chart displays the selected exchange, symbol, interval, provider, and data freshness.
- [ ] Loading, empty, ambiguous, invalid, and provider-error cases are handled.
- [ ] Provider limits, terms, and data freshness are documented.
- [ ] No mock candle data is displayed as if it were real market data.
- [ ] Provider credentials (if any) are not exposed in frontend code.
- [ ] Search and chart requests are validated and reasonably cached.

---

## 12. Out of Scope for the First Version

Unless explicitly requested later, do **not** implement:

- Buy/sell orders or broker integration.
- Portfolio holdings or P&L tracking.
- Recommendations or buy/sell signals.
- Automated trading.
- Guaranteed real-time streaming.
- Paid API integrations.
- News, financial statements, or advanced technical indicators.

These can be added as future modules after the listing-search and candlestick-chart workflow is working.

---

## 13. Implementation Plan

1. Inspect the existing project structure, routing, controller pattern, frontend page layout, and charting library (if already present).
2. Create/register `StockController`.
3. Design internal models/DTOs for stock-search results, exchange listings, details, and candles.
4. Choose and test the free API provider(s) for search/listing verification and OHLC candles.
5. Implement provider adapter(s) and service layer.
6. Implement stock search UI and results.
7. Implement NSE/BSE exchange selection.
8. Implement stock details and candlestick chart.
9. Add data validation, caching, error handling, and loading states.
10. Test both-exchange listings, single-exchange listings, ambiguous search results, invalid query, no candle data, provider outage, and rate-limit responses.

---

## 14. API Research Links

These are starting points for implementation research. Re-check current documentation, terms, endpoints, and free-tier limits at implementation time.

- [TejHQ — API documentation](https://tejhq.dev/docs) — free/keyless open endpoints are described for OHLCV and snapshots; check supported endpoints and data freshness.
- [TejHQ — open financial data overview](https://tejhq.dev/) — overview of open data and API tiers.
- [Indian Stock Market API — GitHub](https://github.com/0xramm/Indian-Stock-Market-API) — community API project describing search, NSE/BSE symbols, and Yahoo Finance-backed data.
- [NSE — official market data and reports](https://www.nseindia.com/) — official exchange information.
- [BSE — official site](https://www.bseindia.com/) — official exchange information.

---

## 15. Final Product Summary

Build a stock-search workflow around `StockController`:

**Search company/stock name → free API lookup → independently confirm NSE and BSE listings → display exchange-specific listed names and symbols → user clicks NSE or BSE → load stock details → display real historical OHLC candles in a candlestick chart.**

Keep the provider replaceable, data clearly labeled, and the application honest about free-data limitations, delay, and availability.
