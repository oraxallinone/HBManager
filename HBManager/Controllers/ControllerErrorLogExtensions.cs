using System;
using System.Diagnostics;
using System.Web.Mvc;
using HBManager.Service;

namespace HBManager.Controllers
{
    internal static class ControllerErrorLogExtensions
    {
        public static void LogExceptionToDatabase(this Controller controller, Exception exception)
        {
            try
            {
                ApplicationErrorLogService.LogExceptionOnce(
                    exception,
                    controller.ControllerContext.HttpContext);
            }
            catch (Exception loggingException)
            {
                Trace.TraceError("Failed to persist a controller exception log: {0}", loggingException);
            }
        }
    }
}
