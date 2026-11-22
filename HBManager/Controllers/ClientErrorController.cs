using System;
using System.Net;
using System.Web.Mvc;
using HBManager.Models;
using HBManager.Service;

namespace HBManager.Controllers
{
    public sealed class ClientErrorController : Controller
    {
        private const int MaximumRequestLength = 32768;
        private readonly ApplicationErrorLogService _errorLogService;

        public ClientErrorController(ApplicationErrorLogService errorLogService)
        {
            _errorLogService = errorLogService ?? throw new ArgumentNullException(nameof(errorLogService));
        }

        [AllowAnonymous]
        [HttpPost]
        [ValidateInput(false)]
        public ActionResult Report(ClientErrorReport report)
        {
            if (!IsSameOriginRequest())
            {
                return new HttpStatusCodeResult(HttpStatusCode.Forbidden);
            }

            if (string.IsNullOrWhiteSpace(Request.ContentType) ||
                !Request.ContentType.StartsWith("application/json", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpStatusCodeResult(HttpStatusCode.BadRequest);
            }

            if (Request.ContentLength > MaximumRequestLength)
            {
                return new HttpStatusCodeResult((HttpStatusCode)413);
            }

            if (report == null ||
                string.IsNullOrWhiteSpace(report.ExceptionType) ||
                report.ExceptionType.Length > 512 ||
                report.Message == null ||
                report.Message.Length > 2000 ||
                (report.StackTrace != null && report.StackTrace.Length > 12000))
            {
                return new HttpStatusCodeResult(HttpStatusCode.BadRequest);
            }

            Guid parsedCorrelationId;
            Guid? parsedCorrelationIdValue = Guid.TryParse(report.CorrelationId, out parsedCorrelationId)
                ? parsedCorrelationId
                : (Guid?)null;

            _errorLogService.LogClientException(
                report.ExceptionType,
                report.Message,
                report.StackTrace,
                parsedCorrelationIdValue);

            return new HttpStatusCodeResult(HttpStatusCode.NoContent);
        }

        private bool IsSameOriginRequest()
        {
            Uri origin;
            if (!Uri.TryCreate(Request.Headers["Origin"], UriKind.Absolute, out origin) || Request.Url == null)
            {
                return false;
            }

            return string.Equals(
                origin.GetLeftPart(UriPartial.Authority),
                Request.Url.GetLeftPart(UriPartial.Authority),
                StringComparison.OrdinalIgnoreCase);
        }
    }
}
