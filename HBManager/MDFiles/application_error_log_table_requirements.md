# Application Error Log Table Requirements

## Purpose

For this ASP.NET application targeting .NET Framework 4.8, use a SQL Server table named **`ApplicationErrorLog`** to store exceptions and the context needed to investigate them.

The table is intended for application errors, not audit history or general business events. Store timestamps in UTC and keep sensitive data out of log records.

## Implementation scope

- Review and implement the error logger in the application's **C# and JavaScript files outside the `Areas` folder**.
- **Do not edit, add, remove, or otherwise change any file under `Areas`**, including nested folders.
- Integrate logging in shared application entry points and only in additional C# or JavaScript files where necessary. Do not add repetitive logging code to every controller or script.
- Capture unhandled server-side exceptions and unhandled browser-side JavaScript errors. Do not log every successful request, `console` message, or handled validation error as an exception.
- Keep server-side exception capture and browser-side error reporting connected to the same `ApplicationErrorLog` table through server-side code.

## Application integration requirements

### C# / ASP.NET MVC

- Use the application's shared MVC exception-handling mechanism for unhandled controller/action exceptions, and the global application error hook as a fallback for errors outside that mechanism.
- Route records through one shared logging service/repository that writes to `dbo.ApplicationErrorLog` using parameterized SQL or the project's existing database-access pattern.
- Avoid duplicate records when an exception is observed by more than one global handler. Use a request/correlation identifier or equivalent request-scoped tracking.
- Do not expose stack traces, SQL details, or raw exception messages in the response sent to the browser.

### JavaScript / browser

- Register shared handlers for `window.onerror` and `unhandledrejection` in a common script/layout used by pages outside `Areas`.
- Send a small JSON error report to a same-origin ASP.NET endpoint outside `Areas`; that endpoint must validate, limit, and sanitize the payload before calling the shared C# logging service.
- When first-party code catches and suppresses a genuine JavaScript exception, report it through the shared logger API so it is not lost; do not report expected validation outcomes as exceptions.
- Prevent errors in the reporting request from causing another report, and avoid blocking normal page behavior while reporting.
- Map browser error name and message to `ExceptionType` and `Message`. Put the available JavaScript stack, script file, function, and line/column details in `StackTrace`; these may be missing in minified scripts or across browser-origin boundaries.
- Use `CorrelationId` when available. Do not persist browser context in additional columns; this table intentionally contains only the columns listed below.
- Do not send passwords, cookies, authorization tokens, full form contents, or other sensitive data from the browser.

## Table columns

| Column | SQL Server type | Required | Purpose |
|---|---|---:|---|
| `ErrorLogId` | `BIGINT IDENTITY(1,1)` | Yes | Primary key for each log record. |
| `OccurredAtUtc` | `DATETIME2(3)` | Yes | UTC time when the exception occurred. Defaults to the database UTC time if the application does not provide it. |
| `ErrorOrigin` | `VARCHAR(16)` | Yes | Identifies whether the record came from `SERVER` or `CLIENT` (browser JavaScript). |
| `Severity` | `VARCHAR(16)` | Yes | Error level, such as `ERROR` or `FATAL`. |
| `ApplicationName` | `NVARCHAR(128)` | Yes | Application or service that recorded the error. |
| `EnvironmentName` | `NVARCHAR(32)` | Yes | Deployment environment, such as `Production`, `Staging`, or `Development`. |
| `ExceptionType` | `NVARCHAR(512)` | Yes | Fully qualified exception class name, for example `System.ArgumentNullException`. For browser errors, use the JavaScript error name, such as `TypeError`. |
| `Message` | `NVARCHAR(MAX)` | Yes | Exception message. Do not treat this as safe to display to end users. |
| `StackTrace` | `NVARCHAR(MAX)` | No | Full stack trace for the exception, including available file, method, and line information. |
| `InnerExceptionDetails` | `NVARCHAR(MAX)` | No | Inner-exception chain, including types, messages, and stack traces where available. |
| `CorrelationId` | `UNIQUEIDENTIFIER` | No | Identifier shared by logs for the same request or operation. |

`ApplicationName` and `EnvironmentName` are required. Populate them from server-side application configuration, not from an untrusted browser payload. `CorrelationId` may be `NULL` when no identifier is available.

## SQL Server table definition

```sql
CREATE TABLE dbo.ApplicationErrorLog
(
    ErrorLogId BIGINT IDENTITY(1,1) NOT NULL
        CONSTRAINT PK_ApplicationErrorLog PRIMARY KEY CLUSTERED,

    OccurredAtUtc DATETIME2(3) NOT NULL
        CONSTRAINT DF_ApplicationErrorLog_OccurredAtUtc
        DEFAULT (SYSUTCDATETIME()),

    ErrorOrigin VARCHAR(16) NOT NULL
        CONSTRAINT DF_ApplicationErrorLog_ErrorOrigin DEFAULT ('SERVER'),

    Severity VARCHAR(16) NOT NULL
        CONSTRAINT DF_ApplicationErrorLog_Severity DEFAULT ('ERROR'),

    ApplicationName NVARCHAR(128) NOT NULL,
    EnvironmentName NVARCHAR(32) NOT NULL,

    ExceptionType NVARCHAR(512) NOT NULL,
    Message NVARCHAR(MAX) NOT NULL,
    StackTrace NVARCHAR(MAX) NULL,
    InnerExceptionDetails NVARCHAR(MAX) NULL,

    CorrelationId UNIQUEIDENTIFIER NULL,

    CONSTRAINT CK_ApplicationErrorLog_Severity
        CHECK (Severity IN ('ERROR', 'FATAL')),

    CONSTRAINT CK_ApplicationErrorLog_ErrorOrigin
        CHECK (ErrorOrigin IN ('SERVER', 'CLIENT'))
);
```

This is the complete table definition for the requested schema. Do not add separate columns for file name, method name, line number, request URL, user agent, or other context.

## Capturing file, method, and line information

`Exception.StackTrace` can contain file and line information when the deployed application has matching debugging symbols (`.pdb` files) and the exception stack includes that frame. In production, line information may be unavailable if symbols are not deployed or the relevant frame was optimized.

When recording an exception:

- Save the exception type, message, full stack trace, and inner-exception details.
- Keep file name, method name, and line number within the `StackTrace` text; this schema does not have separate columns for them.
- Select the frame that actually threw the exception; the top frame is not always the most useful application frame.
- Do not rely on `Exception.Source` as a replacement for the file name or method name; it is a separate, less specific source value.

## Request and additional context

- Generate or propagate one `CorrelationId` per request/operation and include it in related log records. This makes multi-record failures easier to trace.
- This schema has no dedicated request URL, user, or browser columns. Do not expand the schema to store those values; only include safe, essential diagnostic context in `StackTrace` when available.
- Never store passwords, authentication tokens, cookies, payment data, full form contents, or unnecessary personal data in any text field.

## Operational guidance

1. Restrict table access to the application identity and authorized support/operations roles.
2. Set a retention period that matches operational and privacy requirements; periodically archive or delete older records.
3. Ensure logging failures are reported through an appropriate fallback (for example, application/infrastructure monitoring). Do not silently hide a failure to persist an error.
4. Parameterize all database commands used to insert log records.
5. Apply appropriate size limits and sanitization before writing externally supplied values.
6. Do not expose stack traces, SQL details, or raw exception messages in public error responses.
