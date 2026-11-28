using System;
using System.Diagnostics;
using System.Net;
using System.Web;
using System.Web.Mvc;
using System.Web.Optimization;
using System.Web.Routing;
using HBManager.Service;

namespace HBManager
{
    public class MvcApplication : System.Web.HttpApplication
    {
        protected void Application_Start()
        {
            // Outbound HTTPS to Yahoo/TejHQ (and similar) needs modern TLS on .NET Framework.
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;

            AreaRegistration.RegisterAllAreas();
            DependencyResolver.SetResolver(new HBManagerDependencyResolver());
            FilterConfig.RegisterGlobalFilters(GlobalFilters.Filters);
            RouteConfig.RegisterRoutes(RouteTable.Routes);
            BundleConfig.RegisterBundles(BundleTable.Bundles);
        }

        protected void Application_Error()
        {
            var exception = Server.GetLastError();
            if (exception == null)
            {
                return;
            }

            try
            {
                ApplicationErrorLogService.LogExceptionOnce(exception, new HttpContextWrapper(Context));
            }
            catch (Exception loggingException)
            {
                Trace.TraceError("Failed to persist an application exception log: {0}", loggingException);
            }
        }
    }
}
