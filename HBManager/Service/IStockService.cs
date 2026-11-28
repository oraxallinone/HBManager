using System.Threading.Tasks;
using HBManager.Models;

namespace HBManager.Service
{
    public interface IStockService
    {
        Task<StockSearchResponse> SearchAsync(string query);
        Task<StockSearchResult> GetListingAsync(string stockId);
        Task<StockDetailsResponse> GetDetailsAsync(string stockId, string exchange);
        Task<StockCandleResponse> GetCandlesAsync(string stockId, string exchange, string interval, string from, string to);
        Task<StockFundamentalsResponse> GetFundamentalsAsync(string stockId, string exchange);
        Task<StockProviderStatus> GetProviderStatusAsync();
    }
}
