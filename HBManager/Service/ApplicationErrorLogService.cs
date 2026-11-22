using System;
using System.Configuration;
using System.Data;
using System.Data.SqlClient;
using System.Web;

namespace HBManager.Service
{
    public sealed class ApplicationErrorLogService
    {
        private static readonly object LoggedExceptionKey = new object();
        private const string CorrelationIdKey = "HBManager.CorrelationId";

        public static void LogExceptionOnce(Exception exception, HttpContextBase context)
        {
            if (exception == null)
            {
                throw new ArgumentNullException(nameof(exception));
            }

            if (exception.Data.Contains(LoggedExceptionKey))
            {
                return;
            }

            exception.Data[LoggedExceptionKey] = true;

            new ApplicationErrorLogService().LogException(exception, context);
        }

        public void LogException(Exception exception, HttpContextBase context)
        {
            if (exception == null)
            {
                throw new ArgumentNullException(nameof(exception));
            }

            var correlationId = context == null ? (Guid?)null : GetOrCreateCorrelationId(context);
            Insert(
                "SERVER",
                "ERROR",
                exception.GetType().FullName ?? exception.GetType().Name,
                exception.Message,
                exception.StackTrace,
                exception.InnerException == null ? null : exception.InnerException.ToString(),
                correlationId);
        }

        public void LogClientException(
            string exceptionType,
            string message,
            string stackTrace,
            Guid? correlationId)
        {
            if (string.IsNullOrWhiteSpace(exceptionType))
            {
                throw new ArgumentException("An exception type is required.", nameof(exceptionType));
            }

            if (message == null)
            {
                throw new ArgumentNullException(nameof(message));
            }

            Insert("CLIENT", "ERROR", exceptionType, message, stackTrace, null, correlationId);
        }

        private static Guid GetOrCreateCorrelationId(HttpContextBase context)
        {
            var existingValue = context.Items[CorrelationIdKey];
            if (existingValue is Guid existingId)
            {
                return existingId;
            }

            var correlationId = Guid.NewGuid();
            context.Items[CorrelationIdKey] = correlationId;
            return correlationId;
        }

        private static void Insert(
            string errorOrigin,
            string severity,
            string exceptionType,
            string message,
            string stackTrace,
            string innerExceptionDetails,
            Guid? correlationId)
        {
            var connectionString = ConfigurationManager.ConnectionStrings["ConnectionString"];
            if (connectionString == null || string.IsNullOrWhiteSpace(connectionString.ConnectionString))
            {
                throw new ConfigurationErrorsException("The ConnectionString connection string is not configured.");
            }

            var applicationName = GetRequiredSetting("ApplicationName", 128);
            var environmentName = GetRequiredSetting("EnvironmentName", 32);
            const string query = @"
                INSERT INTO dbo.ApplicationErrorLog
                    (ErrorOrigin, Severity, ApplicationName, EnvironmentName,
                     ExceptionType, Message, StackTrace, InnerExceptionDetails, CorrelationId)
                VALUES
                    (@ErrorOrigin, @Severity, @ApplicationName, @EnvironmentName,
                     @ExceptionType, @Message, @StackTrace, @InnerExceptionDetails, @CorrelationId);";

            using (var connection = new SqlConnection(connectionString.ConnectionString))
            using (var command = new SqlCommand(query, connection))
            {
                command.Parameters.Add("@ErrorOrigin", SqlDbType.VarChar, 16).Value = errorOrigin;
                command.Parameters.Add("@Severity", SqlDbType.VarChar, 16).Value = severity;
                command.Parameters.Add("@ApplicationName", SqlDbType.NVarChar, 128).Value = applicationName;
                command.Parameters.Add("@EnvironmentName", SqlDbType.NVarChar, 32).Value = environmentName;
                command.Parameters.Add("@ExceptionType", SqlDbType.NVarChar, 512).Value =
                    Limit(exceptionType, 512);
                command.Parameters.Add("@Message", SqlDbType.NVarChar, -1).Value =
                    Limit(message ?? string.Empty, 16000);
                command.Parameters.Add("@StackTrace", SqlDbType.NVarChar, -1).Value =
                    (object)Limit(stackTrace, 32000) ?? DBNull.Value;
                command.Parameters.Add("@InnerExceptionDetails", SqlDbType.NVarChar, -1).Value =
                    (object)Limit(innerExceptionDetails, 16000) ?? DBNull.Value;
                command.Parameters.Add("@CorrelationId", SqlDbType.UniqueIdentifier).Value =
                    (object)correlationId ?? DBNull.Value;

                connection.Open();
                command.ExecuteNonQuery();
            }
        }

        private static string GetRequiredSetting(string settingName, int maxLength)
        {
            var value = ConfigurationManager.AppSettings[settingName];
            if (string.IsNullOrWhiteSpace(value))
            {
                throw new ConfigurationErrorsException(
                    "The " + settingName + " application setting is required for error logging.");
            }

            value = value.Trim();
            if (value.Length > maxLength)
            {
                throw new ConfigurationErrorsException(
                    "The " + settingName + " application setting must not exceed " + maxLength + " characters.");
            }

            return value;
        }

        private static string Limit(string value, int maxLength)
        {
            if (value == null || value.Length <= maxLength)
            {
                return value;
            }

            const string suffix = " [truncated]";
            return value.Substring(0, maxLength - suffix.Length) + suffix;
        }
    }
}
