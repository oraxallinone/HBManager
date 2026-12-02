using System;
using System.Threading.Tasks;
using System.Web.Mvc;
using HBManager.Service;

namespace HBManager.Controllers
{
    public class StockController : Controller
    {
        private readonly IStockService _stockService;
        private readonly IndianStockMarketProvider _indianMarket;

        public StockController(IStockService stockService)
            : this(stockService, new IndianStockMarketProvider())
        {
        }

        public StockController(IStockService stockService, IndianStockMarketProvider indianMarket)
        {
            _stockService = stockService ?? throw new ArgumentNullException(nameof(stockService));
            _indianMarket = indianMarket ?? throw new ArgumentNullException(nameof(indianMarket));
        }

        // GET: Stock/StockIndex
        public ActionResult StockIndex()
        {
            return View();
        }

        // GET: Stock/IndianMarket — Indian Stock Market API page (NSE/BSE search → verified link → details)
        public ActionResult IndianMarket()
        {
            return View();
        }

        [HttpGet]
        public async Task<JsonResult> Search(string q)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(q))
                {
                    return Json(new { success = false, message = "Enter a company name or stock symbol." }, JsonRequestBehavior.AllowGet);
                }

                var data = await _stockService.SearchAsync(q);
                if (data.Results == null || data.Results.Count == 0)
                {
                    return Json(new { success = true, message = "No matching stock found", data = data }, JsonRequestBehavior.AllowGet);
                }

                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Stock data provider is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> Listing(string stockId)
        {
            try
            {
                var data = await _stockService.GetListingAsync(stockId);
                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Stock data provider is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> Details(string stockId, string exchange)
        {
            try
            {
                var data = await _stockService.GetDetailsAsync(stockId, exchange);
                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Stock data provider is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> Candles(string stockId, string exchange, string interval, string from, string to)
        {
            try
            {
                var data = await _stockService.GetCandlesAsync(stockId, exchange, interval, from, to);
                var payload = new
                {
                    success = true,
                    message = (data.Candles == null || data.Candles.Count == 0)
                        ? "No historical candle data available for this range"
                        : null,
                    data = data
                };

                return new JsonResult
                {
                    Data = payload,
                    JsonRequestBehavior = JsonRequestBehavior.AllowGet,
                    MaxJsonLength = int.MaxValue
                };
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Stock data provider is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> Fundamentals(string stockId, string exchange)
        {
            try
            {
                var data = await _stockService.GetFundamentalsAsync(stockId, exchange);
                return new JsonResult
                {
                    Data = new { success = true, data = data },
                    JsonRequestBehavior = JsonRequestBehavior.AllowGet,
                    MaxJsonLength = int.MaxValue
                };
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Company research data is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> ProviderStatus()
        {
            try
            {
                var data = await _stockService.GetProviderStatusAsync();
                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Unable to check provider status." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> IsmSearch(string q)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(q))
                {
                    return Json(new { success = false, message = "Enter a company name or stock symbol." }, JsonRequestBehavior.AllowGet);
                }

                var data = await _indianMarket.SearchAsync(q);
                if (data.Results == null || data.Results.Count == 0)
                {
                    return Json(new { success = true, message = "No matching stock found", data = data }, JsonRequestBehavior.AllowGet);
                }

                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Indian Stock Market API is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> IsmDetails(string stockId, string exchange)
        {
            try
            {
                var data = await _indianMarket.GetDetailsAsync(stockId, exchange);
                return Json(new { success = true, data = data }, JsonRequestBehavior.AllowGet);
            }
            catch (ArgumentException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (InvalidOperationException ex)
            {
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Indian Stock Market API is temporarily unavailable." }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpGet]
        public async Task<JsonResult> IsmProviderStatus()
        {
            try
            {
                var healthy = await _indianMarket.IsHealthyAsync();
                return Json(new
                {
                    success = true,
                    data = new
                    {
                        provider = IndianStockMarketProvider.ProviderName,
                        freshness = IndianStockMarketProvider.Freshness,
                        remoteBaseUrl = IndianStockMarketProvider.RemoteBaseUrl,
                        healthy = healthy,
                        message = healthy
                            ? "Provider reachable (remote or Yahoo fallback)."
                            : "Provider health check failed."
                    }
                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "Unable to check Indian Stock Market API status." }, JsonRequestBehavior.AllowGet);
            }
        }
    }
}
