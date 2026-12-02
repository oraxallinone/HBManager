-- Add IsQuaterly to SalaryMaster (default 0 / false).
-- Run this once against your live database.

IF COL_LENGTH('dbo.SalaryMaster', 'IsQuaterly') IS NULL
BEGIN
    ALTER TABLE dbo.SalaryMaster
        ADD IsQuaterly BIT NOT NULL
            CONSTRAINT DF_SalaryMaster_IsQuaterly DEFAULT (0) WITH VALUES;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_GetAllSalaryMaster]
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        Id,
        MonthName,
        YearName,
        SalaryAmount,
        Need50,
        Save20,
        Want30,
        FromData,
        ToDate,
        OrderRowAll,
        OrderRowYear,
        IsQuaterly,
        SUM(SalaryAmount) OVER (
            ORDER BY OrderRowAll DESC
            ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING
        ) AS SalaryTillNow
    FROM dbo.SalaryMaster
    ORDER BY OrderRowAll DESC;
END
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_GetSalaryById]
    @Id INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        Id, MonthName, YearName, SalaryAmount, Need50, Save20, Want30,
        FromData, ToDate, OrderRowAll, OrderRowYear, IsQuaterly
    FROM dbo.SalaryMaster
    WHERE Id = @Id;
END
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_GetSalaryByMonthyear]
    @MonthName INT,
    @YearName INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        Id, MonthName, YearName, SalaryAmount, Need50, Save20, Want30,
        FromData, ToDate, OrderRowAll, OrderRowYear, IsQuaterly
    FROM dbo.SalaryMaster
    WHERE MonthName = ISNULL(@MonthName, 0)
      AND YearName = ISNULL(@YearName, 0);
END
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_InsertSalaryMaster]
    @MonthName VARCHAR(20) = NULL,
    @YearName VARCHAR(10) = NULL,
    @SalaryAmount DECIMAL(18,2) = NULL,
    @Need50 DECIMAL(18,2) = NULL,
    @Save20 DECIMAL(18,2) = NULL,
    @Want30 DECIMAL(18,2) = NULL,
    @FromData DATETIME = NULL,
    @ToDate DATETIME = NULL,
    @OrderRowAll INT = NULL,
    @OrderRowYear INT = NULL,
    @IsQuaterly BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO dbo.SalaryMaster
        (MonthName, YearName, SalaryAmount, Need50, Save20, Want30,
         FromData, ToDate, OrderRowAll, OrderRowYear, IsQuaterly)
    VALUES
        (@MonthName, @YearName, @SalaryAmount, @Need50, @Save20, @Want30,
         @FromData, @ToDate, @OrderRowAll, @OrderRowYear, ISNULL(@IsQuaterly, 0));

    SELECT CAST(SCOPE_IDENTITY() AS INT) AS NewId;
END
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_UpdateSalaryMasterById]
    @Id INT,
    @MonthName VARCHAR(20) = NULL,
    @YearName VARCHAR(10) = NULL,
    @SalaryAmount DECIMAL(18,2) = NULL,
    @Need50 DECIMAL(18,2) = NULL,
    @Save20 DECIMAL(18,2) = NULL,
    @Want30 DECIMAL(18,2) = NULL,
    @FromData DATETIME = NULL,
    @ToDate DATETIME = NULL,
    @OrderRowAll INT = NULL,
    @OrderRowYear INT = NULL,
    @IsQuaterly BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.SalaryMaster
    SET
        MonthName = @MonthName,
        YearName = @YearName,
        SalaryAmount = @SalaryAmount,
        Need50 = @Need50,
        Save20 = @Save20,
        Want30 = @Want30,
        FromData = @FromData,
        ToDate = @ToDate,
        OrderRowAll = @OrderRowAll,
        OrderRowYear = @OrderRowYear,
        IsQuaterly = ISNULL(@IsQuaterly, 0)
    WHERE Id = @Id;

    SELECT @@ROWCOUNT AS RowsAffected;
END
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_bargraphBySalary]
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        SalaryMonth = CONCAT(RIGHT(s.YearName, 2), '', LEFT(DATENAME(MONTH, DATEFROMPARTS(s.YearName, s.MonthName, 1)), 3)),
        GrossSalary = s.SalaryAmount,
        TotalExpenses = (
            SELECT SUM(b.Amount) FROM Budget b
            WHERE CAST(b.SpendDate AS DATE) BETWEEN CAST(s.FromData AS DATE) AND CAST(s.ToDate AS DATE)
              AND (b.G4 <> 46 OR b.G4 IS NULL)
        ),
        NonSavingExpn = (
            SELECT SUM(b.Amount) FROM Budget b
            WHERE CAST(b.SpendDate AS DATE) BETWEEN CAST(s.FromData AS DATE) AND CAST(s.ToDate AS DATE)
              AND (b.G4 <> 46 OR b.G4 IS NULL)
              AND (b.G2 <> 3)
        ),
        TotalSavings = (
            SELECT SUM(b.Amount) FROM Budget b
            WHERE CAST(b.SpendDate AS DATE) BETWEEN CAST(s.FromData AS DATE) AND CAST(s.ToDate AS DATE)
              AND b.G2 = 3
        ),
        IsQuaterly = ISNULL(s.IsQuaterly, 0)
    FROM SalaryMaster s
    ORDER BY s.YearName DESC, s.MonthName DESC;
END
GO
