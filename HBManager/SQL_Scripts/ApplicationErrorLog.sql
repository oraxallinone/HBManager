CREATE TABLE dbo.ApplicationErrorLog
(
    ErrorLogId BIGINT IDENTITY(1,1) NOT NULL
        CONSTRAINT PK_ApplicationErrorLog PRIMARY KEY CLUSTERED,

    OccurredAtUtc DATETIME2(3) NOT NULL
        CONSTRAINT DF_ApplicationErrorLog_OccurredAtUtc DEFAULT (SYSUTCDATETIME()),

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
