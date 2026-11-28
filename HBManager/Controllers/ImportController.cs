using HBManager.Models;
using HBManager.Service;
using System;
using System.Collections.Generic;
using System.IO;
using System.Web;
using System.Web.Mvc;

namespace HBManager.Controllers
{
    public class ImportController : Controller
    {
        private readonly IImportService _importService;

        public ImportController(IImportService importService)
        {
            _importService = importService ?? throw new ArgumentNullException(nameof(importService));
        }

        [HttpGet]
        public ActionResult ImportInitiate()
        {
            return View();
        }

        [HttpGet]
        public ActionResult ErrorLogs()
        {
            return View();
        }

        [HttpGet]
        public JsonResult GetErrorLogs()
        {
            try
            {
                var logContent = _importService.ReadAllErrorLogs();
                return Json(new { success = true, logs = logContent }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = ex.Message }, JsonRequestBehavior.AllowGet);
            }
        }

        [HttpPost]
        public JsonResult ClearErrorLogs()
        {
            try
            {
                _importService.ClearAllErrorLogs();
                return Json(new { success = true, message = "Logs cleared successfully." });
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = ex.Message });
            }
        }

        [HttpPost]
        public JsonResult TestException()
        {
            try
            {
                _importService.WriteTestErrorLog();
                return Json(new { success = true, message = "Test exception was written to the log file." });
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = ex.Message });
            }
        }

        [HttpPost]
        public JsonResult LogClientError(string controllerName, string actionName, string message, string details)
        {
            try
            {
                _importService.LogClientError(controllerName, actionName, message, details);
                return Json(new { success = true });
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = ex.Message });
            }
        }

        [HttpGet]
        public JsonResult GetBudgetData(int year, int month, string bankName = null)
        {
            return Json(_importService.GetBudgetData(year, month, bankName), JsonRequestBehavior.AllowGet);
        }

        [HttpGet]
        public JsonResult GetBankNames(int year, int month)
        {
            return Json(_importService.GetBankNames(year, month), JsonRequestBehavior.AllowGet);
        }

        [HttpPost]
        public JsonResult MoveData(List<RowStatusItem> items)
        {
            return Json(_importService.MoveData(items));
        }

        [HttpPost]
        public JsonResult RevertTransfer(int id)
        {
            return Json(_importService.RevertTransfer(id));
        }

        [HttpPost]
        public JsonResult UpdateDetails(int id, string details)
        {
            return Json(_importService.UpdateDetails(id, details));
        }

        [HttpPost]
        public JsonResult ImportInitiate(string sqlScript)
        {
            return Json(_importService.ImportInitiate(sqlScript));
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public JsonResult ReadBudgetImage(HttpPostedFileBase image, string bankName)
        {
            if (image == null || image.ContentLength <= 0)
                return Json(new { success = false, message = "Please select a transaction table image." });
            if (image.ContentLength > 5 * 1024 * 1024)
                return Json(new { success = false, message = "The image must be 5 MB or smaller." });
            if (string.IsNullOrWhiteSpace(image.ContentType) || !image.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
                return Json(new { success = false, message = "The selected file must be an image." });

            try
            {
                byte[] imageBytes;
                using (var memoryStream = new MemoryStream())
                {
                    image.InputStream.CopyTo(memoryStream);
                    imageBytes = memoryStream.ToArray();
                }

                var tessDataPath = Server.MapPath("~/App_Data/tessdata");
                var rows = _importService.ReadBudgetImage(imageBytes, tessDataPath, bankName, out var skippedRows);
                var responseRows = new List<object>();
                foreach (var row in rows)
                {
                    responseRows.Add(new
                    {
                        row.BankName,
                        row.Year,
                        row.Month,
                        row.TransactionType,
                        row.Amount,
                        TransactionDate = row.TransactionDate.ToString("yyyy-MM-ddTHH:mm:ss", System.Globalization.CultureInfo.InvariantCulture),
                        row.Details,
                        row.IsTransfer
                    });
                }

                return Json(new { success = true, rows = responseRows, skippedRows });
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "The local OCR engine could not process this image. Verify that it is a valid image and check the application error log for details." });
            }
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public JsonResult ImportBudgetImageRows(List<BudgetImageImportRow> rows)
        {
            try
            {
                return Json(_importService.ImportBudgetImageRows(rows));
            }
            catch (Exception ex)
            {
                this.LogExceptionToDatabase(ex);
                return Json(new { success = false, message = "The image rows could not be inserted. Please check the server error log." });
            }
        }

        [HttpPost]
        public JsonResult DeleteBudgetInitiate(int id)
        {
            return Json(_importService.DeleteBudgetInitiate(id));
        }
    }
}
