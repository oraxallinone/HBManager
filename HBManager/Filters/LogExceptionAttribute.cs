using System;
using System.Diagnostics;
using System.Web.Mvc;
using HBManager.Service;

namespace HBManager.Filters
{
    public sealed class LogExceptionAttribute : FilterAttribute, IExceptionFilter
    {
        public LogExceptionAttribute()
        {
            Order = int.MaxValue;
        }

        public void OnException(ExceptionContext filterContext)
        {
            if (filterContext == null || filterContext.Exception == null || filterContext.ExceptionHandled)
            {
                return;
            }

            try
            {
                ApplicationErrorLogService.LogExceptionOnce(
                    filterContext.Exception,
                    filterContext.HttpContext);
            }
            catch (Exception loggingException)
            {
                Trace.TraceError("Failed to persist an application exception log: {0}", loggingException);
            }
        }
    }
}
