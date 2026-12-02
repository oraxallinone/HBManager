using System;
using System.Collections.Generic;

namespace HBManager.Models
{
    public class StockSearchResponse
    {
        public string Query { get; set; }
        public string Provider { get; set; }
        public string Freshness { get; set; }
        public List<StockSearchResult> Results { get; set; }

        public StockSearchResponse()
        {
            Results = new List<StockSearchResult>();
        }
    }

    public class StockSearchResult
    {
        public string Id { get; set; }
        public string CompanyName { get; set; }
        public string Isin { get; set; }
        public string ListingStatus { get; set; }
        public StockExchangeMap Exchanges { get; set; }

        public StockSearchResult()
        {
            Exchanges = new StockExchangeMap();
        }
    }

    public class StockExchangeMap
    {
        public StockExchangeListing NSE { get; set; }
        public StockExchangeListing BSE { get; set; }

        public StockExchangeMap()
        {
            NSE = new StockExchangeListing();
            BSE = new StockExchangeListing();
        }
    }

    public class StockExchangeListing
    {
        public bool Listed { get; set; }
        public bool Verified { get; set; }
        public string Symbol { get; set; }
        public string ListedName { get; set; }
        public string ProviderSymbol { get; set; }
    }

    public class StockDetailsResponse
    {
        public string Id { get; set; }
        public string CompanyName { get; set; }
        public string Exchange { get; set; }
        public string Symbol { get; set; }
        public string Provider { get; set; }
        public string Freshness { get; set; }
        public string Currency { get; set; }
        public string DataTimestamp { get; set; }
        public decimal? LatestPrice { get; set; }
        public decimal? PreviousClose { get; set; }
        public decimal? Change { get; set; }
        public decimal? ChangePercent { get; set; }
        public decimal? Open { get; set; }
        public decimal? High { get; set; }
        public decimal? Low { get; set; }
        public decimal? Close { get; set; }
        public long? Volume { get; set; }
    }

    public class StockCandleResponse
    {
        public string CompanyName { get; set; }
        public string Symbol { get; set; }
        public string Exchange { get; set; }
        public string Interval { get; set; }
        public string Provider { get; set; }
        public string Freshness { get; set; }
        public string DataTimestamp { get; set; }
        public List<StockCandle> Candles { get; set; }

        public StockCandleResponse()
        {
            Candles = new List<StockCandle>();
        }
    }

    public class StockCandle
    {
        public string Timestamp { get; set; }
        public decimal Open { get; set; }
        public decimal High { get; set; }
        public decimal Low { get; set; }
        public decimal Close { get; set; }
        public long? Volume { get; set; }
    }

    public class StockProviderStatus
    {
        public string SearchProvider { get; set; }
        public string CandleProvider { get; set; }
        public string Freshness { get; set; }
        public bool SearchHealthy { get; set; }
        public bool CandleHealthy { get; set; }
        public string Message { get; set; }
        public string CandleTradingDate { get; set; }
        public DateTime CheckedAtUtc { get; set; }
    }

    /// <summary>
    /// Company research snapshot for decision support. Informational only — not investment advice.
    /// </summary>
    public class StockFundamentalsResponse
    {
        public string Id { get; set; }
        public string Symbol { get; set; }
        public string Exchange { get; set; }
        public string CompanyName { get; set; }
        public string Provider { get; set; }
        public string Freshness { get; set; }
        public string Disclaimer { get; set; }
        public string DataTimestamp { get; set; }
        public StockCompanyProfile Profile { get; set; }
        public StockValuationMetrics Valuation { get; set; }
        public StockProfitabilityMetrics Profitability { get; set; }
        public StockGrowthMetrics Growth { get; set; }
        public StockFinancialHealthMetrics FinancialHealth { get; set; }
        public StockDividendMetrics Dividends { get; set; }
        public StockTradingMetrics Trading { get; set; }
        public StockAnalystSnapshot Analyst { get; set; }
        public List<StockCorporateAction> CorporateActions { get; set; }
        public List<string> Indices { get; set; }
        public List<StockPeerInfo> Peers { get; set; }
        public decimal? LastPrice { get; set; }
        public decimal? PreviousClose { get; set; }
        public decimal? ChangePercent { get; set; }

        public StockFundamentalsResponse()
        {
            Profile = new StockCompanyProfile();
            Valuation = new StockValuationMetrics();
            Profitability = new StockProfitabilityMetrics();
            Growth = new StockGrowthMetrics();
            FinancialHealth = new StockFinancialHealthMetrics();
            Dividends = new StockDividendMetrics();
            Trading = new StockTradingMetrics();
            Analyst = new StockAnalystSnapshot();
            CorporateActions = new List<StockCorporateAction>();
            Indices = new List<string>();
            Peers = new List<StockPeerInfo>();
            Disclaimer = "Informational only. Not investment advice. Verify before making any buy/sell decision.";
        }
    }

    public class StockCompanyProfile
    {
        public string Sector { get; set; }
        public string Industry { get; set; }
        public string Country { get; set; }
        public string Website { get; set; }
        public string City { get; set; }
        public long? FullTimeEmployees { get; set; }
        public string BusinessSummary { get; set; }
    }

    public class StockValuationMetrics
    {
        public decimal? MarketCap { get; set; }
        public decimal? EnterpriseValue { get; set; }
        public decimal? TrailingPE { get; set; }
        public decimal? ForwardPE { get; set; }
        public decimal? PegRatio { get; set; }
        public decimal? PriceToBook { get; set; }
        public decimal? PriceToSales { get; set; }
        public decimal? EnterpriseToRevenue { get; set; }
        public decimal? EnterpriseToEbitda { get; set; }
        public decimal? BookValue { get; set; }
        public decimal? TrailingEps { get; set; }
        public decimal? ForwardEps { get; set; }
    }

    public class StockProfitabilityMetrics
    {
        public decimal? ProfitMargins { get; set; }
        public decimal? OperatingMargins { get; set; }
        public decimal? GrossMargins { get; set; }
        public decimal? ReturnOnEquity { get; set; }
        public decimal? ReturnOnAssets { get; set; }
        public decimal? ReturnOnCapitalEmployed { get; set; }
        public decimal? Ebitda { get; set; }
        public decimal? NetIncomeToCommon { get; set; }
        public decimal? QualityScore { get; set; }
    }

    public class StockPeerInfo
    {
        public string Symbol { get; set; }
        public string Name { get; set; }
    }

    public class StockGrowthMetrics
    {
        public decimal? RevenueGrowth { get; set; }
        public decimal? EarningsGrowth { get; set; }
        public decimal? EarningsQuarterlyGrowth { get; set; }
        public decimal? RevenuePerShare { get; set; }
        public decimal? TotalRevenue { get; set; }
    }

    public class StockFinancialHealthMetrics
    {
        public decimal? TotalCash { get; set; }
        public decimal? TotalDebt { get; set; }
        public decimal? DebtToEquity { get; set; }
        public decimal? CurrentRatio { get; set; }
        public decimal? QuickRatio { get; set; }
        public decimal? FreeCashflow { get; set; }
        public decimal? OperatingCashflow { get; set; }
        public decimal? TotalCashPerShare { get; set; }
    }

    public class StockDividendMetrics
    {
        public decimal? DividendRate { get; set; }
        public decimal? DividendYield { get; set; }
        public decimal? PayoutRatio { get; set; }
        public decimal? FiveYearAvgDividendYield { get; set; }
        public string ExDividendDate { get; set; }
    }

    public class StockTradingMetrics
    {
        public decimal? FiftyTwoWeekLow { get; set; }
        public decimal? FiftyTwoWeekHigh { get; set; }
        public decimal? FiftyDayAverage { get; set; }
        public decimal? TwoHundredDayAverage { get; set; }
        public decimal? Beta { get; set; }
        public long? AverageVolume { get; set; }
        public long? AverageVolume10Day { get; set; }
        public long? SharesOutstanding { get; set; }
        public long? FloatShares { get; set; }
        public decimal? ShortRatio { get; set; }
        public decimal? HeldPercentInsiders { get; set; }
        public decimal? HeldPercentInstitutions { get; set; }
    }

    public class StockAnalystSnapshot
    {
        public decimal? TargetHighPrice { get; set; }
        public decimal? TargetLowPrice { get; set; }
        public decimal? TargetMeanPrice { get; set; }
        public decimal? TargetMedianPrice { get; set; }
        public decimal? RecommendationMean { get; set; }
        public string RecommendationKey { get; set; }
        public int? NumberOfAnalystOpinions { get; set; }
        public string Note { get; set; }
    }

    public class StockCorporateAction
    {
        public string Exchange { get; set; }
        public string Type { get; set; }
        public string ExDate { get; set; }
        public string RecordDate { get; set; }
        public decimal? CashAmount { get; set; }
        public string Subject { get; set; }
    }

    /// <summary>
    /// Detail payload aligned with Indian Stock Market API /stock fields.
    /// </summary>
    public class IndianStockMarketDetailResponse
    {
        public string Id { get; set; }
        public string Symbol { get; set; }
        public string Exchange { get; set; }
        public string Ticker { get; set; }
        public string CompanyName { get; set; }
        public string Provider { get; set; }
        public string Freshness { get; set; }
        public string SourceMode { get; set; }
        public string Currency { get; set; }
        public string DataTimestamp { get; set; }
        public decimal? LatestPrice { get; set; }
        public decimal? Change { get; set; }
        public decimal? ChangePercent { get; set; }
        public decimal? PreviousClose { get; set; }
        public decimal? Open { get; set; }
        public decimal? High { get; set; }
        public decimal? Low { get; set; }
        public decimal? Close { get; set; }
        public decimal? YearHigh { get; set; }
        public decimal? YearLow { get; set; }
        public long? Volume { get; set; }
        public decimal? MarketCap { get; set; }
        public decimal? PeRatio { get; set; }
        public decimal? DividendYield { get; set; }
        public decimal? BookValue { get; set; }
        public decimal? EarningsPerShare { get; set; }
        public string Sector { get; set; }
        public string Industry { get; set; }
        public string VerifiedLink { get; set; }
        public string AlternateExchange { get; set; }
        public string AlternateTicker { get; set; }
        public string AlternateApiUrl { get; set; }
        public string Disclaimer { get; set; }
    }
}
