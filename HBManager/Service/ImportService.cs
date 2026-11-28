using HBManager.Models;
using System;
using System.Collections.Generic;
using System.Configuration;
using System.Data;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Web;
using System.Web.Hosting;
using Tesseract;

namespace HBManager.Service
{
    public class ImportService : IImportService
    {
        private static readonly object LogFileLock = new object();
        private static readonly Regex BudgetImageRowRegex = new Regex(
            @"^\s*(?:\d{1,2}[.)°]?\s*)?[\[(]?\d{1,8}[\]\).,]?\s+(?<bank>[A-Za-z0-9_-]+)\s+(?<year>20\d{2})\s+(?<month>0?[1-9]|1[0-2])\s+(?<type>Debit|Credit)\s+(?<amount>\d[\d,]*(?:[.,]\d{1,2})?)\s*\|?\s+(?<date>\d{4}-\d{1,2}-\d{1,2})\s*(?<time>(?:\d{1,2}:\d{2}[:\x27.]\d{2}|\d{1,2}:\d{4}|\d{3,4}[:\x27.]\d{2})(?:[.,]\d+)?)\s+(?<details>.*?)\s+(?<transfer>[01])(?=\s*$|\s+\d{4}-\d{1,2}-\d{1,2})(?:\s+.*)?\s*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled | RegexOptions.CultureInvariant);
        private static readonly Regex MobileTransactionRegex = new Regex(
            @"^(?<details>.*?)(?<sign>[+\-\u2212])\s*[^\d]*(?<amount>\d[\d,]*(?:\.\d{1,2})?)\s*$",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);
        private static readonly Regex MobileDateRegex = new Regex(
            @"(?<day>\d{1,2})\s*(?<month>[A-Za-z]{3,9})\s+(?<year>20\d{2})[,\s]+(?<hour>\d{1,2}):(?<minute>\d{2})\s*(?<ampm>AM|PM)\b",
            RegexOptions.IgnoreCase | RegexOptions.Compiled | RegexOptions.CultureInvariant);
        private readonly string _connectionString;
        private readonly string _logDirectoryPath;
        private readonly string _logFilePath;

        public ImportService()
        {
            _connectionString = ConfigurationManager.ConnectionStrings["ConnectionString"].ConnectionString;
            _logDirectoryPath = HostingEnvironment.MapPath("~/App_Data/ErrorLogs")
                ?? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "App_Data", "ErrorLogs");
            _logFilePath = Path.Combine(_logDirectoryPath, "ErrorLogs.txt");
        }

        public bool ExecuteImport(object importPayload, out string errorMessage)
        {
            errorMessage = string.Empty;

            try
            {
                var sqlScript = importPayload as string ?? importPayload?.ToString() ?? string.Empty;
                var result = ImportInitiate(sqlScript);

                var successProperty = result?.GetType().GetProperty("success");
                var success = successProperty != null && successProperty.GetValue(result) is bool boolValue && boolValue;

                if (!success)
                {
                    var messageProperty = result?.GetType().GetProperty("message");
                    errorMessage = messageProperty != null ? messageProperty.GetValue(result)?.ToString() ?? string.Empty : "Import failed.";
                    return false;
                }

                return true;
            }
            catch (Exception ex)
            {
                errorMessage = ex.Message;
                LogErrorDetails(ex, "ImportController", "ExecuteImport");
                return false;
            }
        }

        public void LogErrorDetails(Exception exception, string controllerName, string actionName)
        {
            try
            {
                var context = HttpContext.Current == null ? null : new HttpContextWrapper(HttpContext.Current);
                ApplicationErrorLogService.LogExceptionOnce(exception, context);
            }
            catch (Exception loggingException)
            {
                Trace.TraceError("Failed to persist an import exception log: {0}", loggingException);
            }

            try
            {
                AppendErrorLog(exception, controllerName, actionName);
            }
            catch (Exception fileLoggingException)
            {
                Trace.TraceError("Failed to append an import exception to the legacy file log: {0}", fileLoggingException);
            }
        }

        public void WriteTestErrorLog()
        {
            var exception = new InvalidOperationException("Test exception generated from the Import Error Logs page.");
            LogErrorDetails(exception, "ImportController", "TestException");
        }

        public void LogClientError(string controllerName, string actionName, string message, string details)
        {
            var safeMessage = LimitLogField(message, 1000);
            var safeDetails = LimitLogField(details, 4000);
            var exceptionMessage = "Client-side error: " + safeMessage;
            if (!string.IsNullOrEmpty(safeDetails))
            {
                exceptionMessage += Environment.NewLine + "Details: " + safeDetails;
            }

            try
            {
                new ApplicationErrorLogService().LogClientException(
                    "JavaScriptError",
                    safeMessage,
                    safeDetails,
                    null);
            }
            catch (Exception loggingException)
            {
                Trace.TraceError("Failed to persist an import client error log: {0}", loggingException);
            }

            try
            {
                var exception = new InvalidOperationException(exceptionMessage);
                AppendErrorLog(
                    exception,
                    LimitLogField(controllerName, 100),
                    LimitLogField(actionName, 100));
            }
            catch (Exception fileLoggingException)
            {
                Trace.TraceError("Failed to append an import client error to the legacy file log: {0}", fileLoggingException);
            }
        }

        private void AppendErrorLog(Exception exception, string controllerName, string actionName)
        {
            lock (LogFileLock)
            {
                Directory.CreateDirectory(_logDirectoryPath);

                var stackTrace = new StackTrace(exception, true);
                var stackFrame = stackTrace.FrameCount > 0 ? stackTrace.GetFrame(0) : null;

                var fileName = stackFrame?.GetFileName() ?? "N/A";
                var lineNumber = stackFrame?.GetFileLineNumber() ?? 0;
                var methodName = stackFrame?.GetMethod()?.Name ?? "N/A";

                using (var writer = new StreamWriter(_logFilePath, true))
                {
                    writer.WriteLine(new string('=', 80));
                    writer.WriteLine($"Timestamp   : {DateTime.UtcNow:yyyy-MM-dd HH:mm:ss} UTC");
                    writer.WriteLine($"Controller  : {controllerName}");
                    writer.WriteLine($"Action      : {actionName}");
                    writer.WriteLine($"Source File : {fileName}");
                    writer.WriteLine($"Method      : {methodName}");
                    writer.WriteLine($"Line Number : {lineNumber}");
                    writer.WriteLine($"Error Type  : {exception.GetType().FullName}");
                    writer.WriteLine($"Message     : {exception.Message}");
                    writer.WriteLine("Stack Trace :");
                    writer.WriteLine(exception.StackTrace);
                    writer.WriteLine(new string('=', 80));
                    writer.WriteLine();
                }
            }
        }

        private static string LimitLogField(string value, int maxLength)
        {
            if (string.IsNullOrEmpty(value))
            {
                return string.Empty;
            }

            var normalized = value.Replace("\r", " ").Replace("\n", " ");
            return normalized.Length <= maxLength ? normalized : normalized.Substring(0, maxLength);
        }

        public string ReadAllErrorLogs()
        {
            lock (LogFileLock)
            {
                if (!File.Exists(_logFilePath))
                {
                    return "No error logs found.";
                }

                return File.ReadAllText(_logFilePath);
            }
        }

        public void ClearAllErrorLogs()
        {
            lock (LogFileLock)
            {
                Directory.CreateDirectory(_logDirectoryPath);
                using (new StreamWriter(_logFilePath, false))
                {
                }
            }
        }

        public List<Dictionary<string, object>> GetBudgetData(int year, int month, string bankName)
        {
            var rows = new List<Dictionary<string, object>>();
            using (var connection = new SqlConnection(_connectionString))
            using (var command = new SqlCommand("dbo.GetBudgetInitiateBySalaryMonth", connection))
            {
                command.CommandType = CommandType.StoredProcedure;
                command.Parameters.AddWithValue("@Year", year);
                command.Parameters.AddWithValue("@Month", month);
                command.Parameters.Add("@BankName", SqlDbType.VarChar, 150).Value = bankName ?? string.Empty;
                connection.Open();
                using (var reader = command.ExecuteReader())
                {
                    while (reader.Read())
                    {
                        var row = new Dictionary<string, object>();
                        for (var index = 0; index < reader.FieldCount; index++)
                            row[reader.GetName(index)] = reader.GetValue(index);
                        rows.Add(row);
                    }
                }
            }
            return rows;
        }

        public List<string> GetBankNames(int year, int month)
        {
            var bankNames = new List<string>();
            const string query = @"
                SELECT DISTINCT bi.[BankName]
                FROM [dbo].[BudgetInitiate] bi
                INNER JOIN [dbo].[SalaryMaster] sm
                    ON sm.YearName = @Year AND sm.MonthName = @Month
                WHERE bi.TransactionDate >= CAST(sm.FromData AS DATE)
                    AND bi.TransactionDate < DATEADD(DAY, 1, CAST(sm.ToDate AS DATE))
                    AND NULLIF(LTRIM(RTRIM(bi.[BankName])), '') IS NOT NULL
                ORDER BY bi.[BankName]";

            using (var connection = new SqlConnection(_connectionString))
            using (var command = new SqlCommand(query, connection))
            {
                command.Parameters.AddWithValue("@Year", year);
                command.Parameters.AddWithValue("@Month", month);
                connection.Open();
                using (var reader = command.ExecuteReader())
                    while (reader.Read())
                        bankNames.Add(reader.GetString(0).Trim());
            }
            return bankNames;
        }

        public object MoveData(List<RowStatusItem> items)
        {
            if (items == null || items.Count == 0)
                return new { success = false, message = "No row assignments were selected to move." };

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                {
                    connection.Open();
                    using (var command = new SqlCommand("dbo.usp_moveInitiateToBudget", connection))
                    {
                        command.CommandType = CommandType.StoredProcedure;
                        command.Parameters.Add("@Id", SqlDbType.Int);
                        command.Parameters.Add("@Status", SqlDbType.VarChar, 10);
                        foreach (var item in items)
                        {
                            command.Parameters["@Id"].Value = item.Id;
                            command.Parameters["@Status"].Value = item.Status;
                            command.ExecuteNonQuery();
                        }
                    }
                }
                return new { success = true, message = "Successfully updated statuses and transferred records to the Budget database!" };
            }
            catch (Exception ex)
            {
                LogErrorDetails(ex, "ImportController", "MoveData");
                return new { success = false, message = "Error handling data transfer migration: " + ex.Message };
            }
        }

        public object RevertTransfer(int id)
        {
            if (id <= 0)
                return new { success = false, message = "Invalid record id for revert." };

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand("UPDATE [dbo].[BudgetInitiate] SET [IsTransfer] = NULL WHERE [Id] = @Id", connection))
                {
                    command.Parameters.AddWithValue("@Id", id);
                    connection.Open();
                    command.ExecuteNonQuery();
                }
                return new { success = true, message = "Record reverted successfully." };
            }
            catch (Exception ex)
            {
                LogErrorDetails(ex, "ImportController", "RevertTransfer");
                return new { success = false, message = "Error reverting record: " + ex.Message };
            }
        }

        public object UpdateDetails(int id, string details)
        {
            if (id <= 0)
                return new { success = false, message = "Invalid record id." };

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand(@"UPDATE [dbo].[BudgetInitiate] SET [Details] = @Details WHERE [Id] = @Id", connection))
                {
                    command.Parameters.Add("@Details", SqlDbType.NVarChar, -1).Value = (object)(details ?? string.Empty);
                    command.Parameters.Add("@Id", SqlDbType.Int).Value = id;
                    connection.Open();
                    if (command.ExecuteNonQuery() == 0)
                        return new { success = false, message = "Record was not found." };
                }
                return new { success = true, message = "Details updated successfully." };
            }
            catch (Exception ex)
            {
                LogErrorDetails(ex, "ImportController", "UpdateDetails");
                return new { success = false, message = "Error updating details: " + ex.Message };
            }
        }

        public object ImportInitiate(string sqlScript)
        {
            if (string.IsNullOrWhiteSpace(sqlScript))
                return new { success = false, message = "The input script cannot be empty." };

            var cleanScript = sqlScript.Trim();
            if (cleanScript.ToUpper().Contains("VALUES"))
            {
                var valuesIndex = cleanScript.ToUpper().IndexOf("VALUES");
                cleanScript = cleanScript.Substring(valuesIndex + 6).Trim();
            }
            cleanScript = cleanScript.TrimEnd(';', ' ', '\r', '\n');
            if (cleanScript.EndsWith(","))
                cleanScript = cleanScript.Substring(0, cleanScript.Length - 1).Trim();

            var masterSqlQuery = $@"
        BEGIN TRANSACTION;
        BEGIN TRY
            DECLARE @StagingTable TABLE (
                [BankName] VARCHAR(150), [Year] INT, [Month] INT, [TransactionType] VARCHAR(20),
                [Amount] DECIMAL(18,2), [TransactionDate] DATETIME, [Details] NVARCHAR(MAX), [IsTransfer] BIT
            );
            INSERT INTO @StagingTable VALUES {cleanScript};
            DECLARE @TotalPasted INT = (SELECT COUNT(*) FROM @StagingTable);
            DELETE S FROM @StagingTable S
            WHERE EXISTS (
                SELECT 1 FROM [dbo].[BudgetInitiate] B
                WHERE B.[TransactionType] = S.[TransactionType]
                  AND B.[Amount] = S.[Amount]
                  AND B.[TransactionDate] = S.[TransactionDate]
                  AND ISNULL(B.[Details], '') = ISNULL(S.[Details], '')
            );
            DECLARE @Inserted INT = 0;
            INSERT INTO [dbo].[BudgetInitiate]
                ([BankName], [Year], [Month], [TransactionType], [Amount], [TransactionDate], [Details], [IsTransfer])
            SELECT [BankName], [Year], [Month], [TransactionType], [Amount], [TransactionDate], [Details], [IsTransfer]
            FROM @StagingTable;
            SET @Inserted = @@ROWCOUNT;
            COMMIT TRANSACTION;
            SELECT @Inserted AS InsertedRows, (@TotalPasted - @Inserted) AS DuplicateRows, 0 AS ErrorRows;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            SELECT 0 AS InsertedRows, 0 AS DuplicateRows, 1 AS ErrorRows;
        END CATCH";

            try
            {
                var insertedCount = 0;
                var duplicateCount = 0;
                var errorCount = 0;
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand(masterSqlQuery, connection))
                {
                    connection.Open();
                    using (var reader = command.ExecuteReader())
                    {
                        if (reader.Read())
                        {
                            insertedCount = Convert.ToInt32(reader["InsertedRows"]);
                            duplicateCount = Convert.ToInt32(reader["DuplicateRows"]);
                            errorCount = Convert.ToInt32(reader["ErrorRows"]);
                        }
                    }
                }

                if (errorCount > 0)
                    return new { success = false, message = "Database Error: SQL execution failed. Please verify the structural layout of your value data blocks." };
                return new
                {
                    success = true,
                    inserted = insertedCount,
                    duplicates = duplicateCount,
                    errors = errorCount,
                    message = $"Process complete. Inserted: {insertedCount} row(s). Duplicates skipped: {duplicateCount} row(s)."
                };
            }
            catch (Exception ex)
            {
                LogErrorDetails(ex, "ImportController", "ImportInitiate");
                return new { success = false, message = "Execution Failure: " + ex.Message };
            }
        }

        public List<BudgetImageImportRow> ReadBudgetImage(byte[] imageBytes, string tessDataPath, string defaultBankName, out int skippedRows)
        {
            if (imageBytes == null || imageBytes.Length == 0)
                throw new ArgumentException("The uploaded image is empty.", nameof(imageBytes));
            if (string.IsNullOrWhiteSpace(tessDataPath) || !Directory.Exists(tessDataPath))
                throw new DirectoryNotFoundException("The OCR language data directory was not found.");

            string extractedText;
            List<OcrTextLine> ocrLines;
            using (var engine = new TesseractEngine(tessDataPath, "eng+hin", EngineMode.Default))
            using (var image = Pix.LoadFromMemory(imageBytes))
            {
                int originalRows;
                float originalConfidence;
                using (var originalPage = engine.Process(image, PageSegMode.SingleBlock))
                {
                    extractedText = originalPage.GetText();
                    ocrLines = ReadOcrTextLines(originalPage);
                    originalRows = CountParseableImageRows(extractedText);
                    originalConfidence = originalPage.GetMeanConfidence();
                }

                try
                {
                    using (var enhancedImage = PrepareImageForOcr(image))
                    using (var enhancedPage = engine.Process(enhancedImage, PageSegMode.Auto))
                    {
                        var enhancedText = enhancedPage.GetText();
                        var enhancedRows = CountParseableImageRows(enhancedText);
                        if (enhancedRows > originalRows
                            || (enhancedRows == originalRows
                                && enhancedPage.GetMeanConfidence() > originalConfidence))
                        {
                            extractedText = enhancedText;
                            ocrLines = ReadOcrTextLines(
                                enhancedPage,
                                image.Height / (float)enhancedImage.Height);
                        }
                    }
                }
                catch (TesseractException ex)
                {
                    LogErrorDetails(ex, "ImportController", "ReadBudgetImageEnhancedPass");
                }
                catch (ArgumentException ex)
                {
                    LogErrorDetails(ex, "ImportController", "ReadBudgetImageEnhancedPass");
                }
                catch (InvalidOperationException ex)
                {
                    LogErrorDetails(ex, "ImportController", "ReadBudgetImageEnhancedPass");
                }
            }

            var rows = new List<BudgetImageImportRow>();
            skippedRows = 0;
            foreach (var line in extractedText.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                var match = BudgetImageRowRegex.Match(line);
                if (!match.Success)
                {
                    if (Regex.IsMatch(line, @"\b(Debit|Credit)\b", RegexOptions.IgnoreCase))
                        skippedRows++;
                    continue;
                }

                int year;
                int month;
                decimal amount;
                DateTime transactionDate;
                var timeText = match.Groups["time"].Value;
                var firstTimeSeparator = timeText.IndexOfAny(new[] { ':', '\'' });
                var secondColon = firstTimeSeparator >= 0 ? timeText.IndexOf(':', firstTimeSeparator + 1) : -1;
                if (firstTimeSeparator >= 0 && secondColon < 0)
                {
                    var compactTime = timeText.Substring(0, firstTimeSeparator);
                    var seconds = timeText.Substring(firstTimeSeparator + 1);
                    if (compactTime.Length == 3 || compactTime.Length == 4)
                    {
                        var hourLength = compactTime.Length - 2;
                        timeText = compactTime.Substring(0, hourLength) + ":"
                            + compactTime.Substring(hourLength, 2) + ":" + seconds;
                    }
                    else
                    {
                        var rightSide = timeText.Substring(firstTimeSeparator + 1);
                        if (rightSide.Length >= 4
                            && char.IsDigit(rightSide[0])
                            && char.IsDigit(rightSide[1])
                            && char.IsDigit(rightSide[2])
                            && char.IsDigit(rightSide[3]))
                        {
                            timeText = compactTime + ":" + rightSide.Substring(0, 2) + ":" + rightSide.Substring(2, 2) + rightSide.Substring(4);
                        }
                        else
                        {
                            var separatorIndex = timeText.IndexOfAny(new[] { '.', ',', '\'' }, firstTimeSeparator + 1);
                            if (separatorIndex >= 0)
                                timeText = timeText.Substring(0, separatorIndex) + ":" + timeText.Substring(separatorIndex + 1);
                        }
                    }
                }
                timeText = timeText.Replace(',', '.').Replace('\'', ':');
                var dateTimeText = match.Groups["date"].Value + " " + timeText;
                var dateFormats = new[] { "yyyy-M-d H:mm:ss", "yyyy-M-d H:mm:ss.FFF", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm:ss.FFF" };
                var amountText = match.Groups["amount"].Value;
                var lastComma = amountText.LastIndexOf(',');
                if (lastComma >= 0 && amountText.IndexOf('.') < 0 && amountText.Length - lastComma <= 3)
                    amountText = amountText.Substring(0, lastComma) + "." + amountText.Substring(lastComma + 1);
                else
                    amountText = amountText.Replace(",", string.Empty);

                if (!int.TryParse(match.Groups["year"].Value, NumberStyles.None, CultureInfo.InvariantCulture, out year)
                    || !int.TryParse(match.Groups["month"].Value, NumberStyles.None, CultureInfo.InvariantCulture, out month)
                    || !decimal.TryParse(amountText, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out amount)
                    || !DateTime.TryParseExact(dateTimeText, dateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out transactionDate))
                {
                    skippedRows++;
                    continue;
                }

                rows.Add(new BudgetImageImportRow
                {
                    BankName = match.Groups["bank"].Value.Trim(),
                    Year = year,
                    Month = month,
                    TransactionType = match.Groups["type"].Value.Equals("Credit", StringComparison.OrdinalIgnoreCase) ? "Credit" : "Debit",
                    Amount = amount,
                    TransactionDate = transactionDate,
                    Details = match.Groups["details"].Value.Trim(),
                    IsTransfer = match.Groups["transfer"].Value == "1"
                });
            }

            if (rows.Count == 0)
            {
                int skippedMobileRows;
                var rupeeOcrTokens = ReadRupeeOcrAmountTokens(imageBytes, tessDataPath);
                var mobileRows = ReadMobileTransactionRows(
                    ocrLines,
                    rupeeOcrTokens,
                    defaultBankName,
                    out skippedMobileRows);
                skippedRows += skippedMobileRows;
                if (mobileRows.Count > 0)
                    return mobileRows;
            }

            return rows;
        }

        private static Pix PrepareImageForOcr(Pix image)
        {
            var scale = (long)image.Width * image.Height <= 4000000L ? 1.5f : 1f;
            using (var grayscaleImage = image.ConvertTo8(0))
            using (var scaledImage = scale > 1f
                ? grayscaleImage.Scale(scale, scale)
                : grayscaleImage.Clone())
            {
                return scaledImage.BinarizeOtsuAdaptiveThreshold(32, 32, 0, 0, 0.1f);
            }
        }

        private static int CountParseableImageRows(string text)
        {
            var count = 0;
            foreach (var line in text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                if (BudgetImageRowRegex.IsMatch(line) || MobileTransactionRegex.IsMatch(line))
                    count++;
            }

            return count;
        }

        private static List<OcrTextLine> ReadOcrTextLines(Page page, float coordinateScale = 1f)
        {
            var lines = new List<OcrTextLine>();
            using (var iterator = page.GetIterator())
            {
                iterator.Begin();
                do
                {
                    Rect bounds;
                    var text = iterator.GetText(PageIteratorLevel.TextLine);
                    if (!string.IsNullOrWhiteSpace(text)
                        && iterator.TryGetBoundingBox(PageIteratorLevel.TextLine, out bounds))
                    {
                        lines.Add(new OcrTextLine
                        {
                            Text = text.Trim(),
                            Top = (int)Math.Round(bounds.Y1 * coordinateScale),
                            Height = (int)Math.Round((bounds.Y2 - bounds.Y1) * coordinateScale)
                        });
                    }
                }
                while (iterator.Next(PageIteratorLevel.TextLine));
            }

            lines.Sort((left, right) => left.Top.CompareTo(right.Top));
            return lines;
        }

        private static List<OcrTextLine> ReadRupeeOcrAmountTokens(byte[] imageBytes, string tessDataPath)
        {
            using (var engine = new TesseractEngine(tessDataPath, "hin", EngineMode.Default))
            using (var image = Pix.LoadFromMemory(imageBytes))
            using (var page = engine.Process(image, PageSegMode.SingleBlock))
            {
                var tokens = new List<OcrTextLine>();
                using (var iterator = page.GetIterator())
                {
                    iterator.Begin();
                    do
                    {
                        var text = iterator.GetText(PageIteratorLevel.Word);
                        var match = MobileTransactionRegex.Match(text ?? string.Empty);
                        Rect bounds;
                        if (match.Success
                            && HasRupeeGlyphEvidence(text, match)
                            && iterator.TryGetBoundingBox(PageIteratorLevel.Word, out bounds))
                        {
                            tokens.Add(new OcrTextLine
                            {
                                Text = text.Trim(),
                                Top = bounds.Y1,
                                Height = bounds.Y2 - bounds.Y1,
                                Confidence = iterator.GetConfidence(PageIteratorLevel.Word)
                            });
                        }
                    }
                    while (iterator.Next(PageIteratorLevel.Word));
                }

                tokens.Sort((left, right) => left.Top.CompareTo(right.Top));
                return tokens;
            }
        }

        private static List<BudgetImageImportRow> ReadMobileTransactionRows(
            List<OcrTextLine> lines,
            List<OcrTextLine> rupeeOcrTokens,
            string defaultBankName,
            out int skippedRows)
        {
            var candidates = new List<MobileTransactionCandidate>();
            foreach (var line in lines)
            {
                var match = MobileTransactionRegex.Match(line.Text);
                if (!match.Success)
                    continue;

                decimal amount;
                var amountText = match.Groups["amount"].Value.Replace(",", string.Empty);
                if (!decimal.TryParse(amountText, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out amount))
                    continue;

                amount = CorrectLeadingRupeeMisread(
                    line,
                    match,
                    amount,
                    rupeeOcrTokens);

                var details = Regex.Replace(match.Groups["details"].Value, @"^[^A-Za-z0-9]+", string.Empty).Trim();
                if (string.IsNullOrWhiteSpace(details))
                    continue;

                candidates.Add(new MobileTransactionCandidate
                {
                    Line = line,
                    Details = details,
                    Amount = amount,
                    TransactionType = match.Groups["sign"].Value == "-" || match.Groups["sign"].Value == "\u2212"
                        ? "Debit"
                        : "Credit"
                });
            }

            var rows = new List<BudgetImageImportRow>();
            skippedRows = 0;
            for (var index = 0; index < candidates.Count; index++)
            {
                var candidate = candidates[index];
                var nextCandidateTop = index + 1 < candidates.Count ? candidates[index + 1].Line.Top : int.MaxValue;
                var maxDateLineGap = Math.Max(80, candidate.Line.Height * 3);
                DateTime transactionDate = default(DateTime);
                var hasDate = false;

                foreach (var line in lines)
                {
                    var lineGap = line.Top - candidate.Line.Top;
                    if (lineGap <= 0 || line.Top >= nextCandidateTop)
                        continue;
                    if (lineGap > maxDateLineGap)
                        break;
                    if (TryParseMobileDate(line.Text, out transactionDate))
                    {
                        hasDate = true;
                        break;
                    }
                }

                if (!hasDate)
                {
                    skippedRows++;
                    continue;
                }

                rows.Add(new BudgetImageImportRow
                {
                    BankName = (defaultBankName ?? string.Empty).Trim(),
                    Year = transactionDate.Year,
                    Month = transactionDate.Month,
                    TransactionType = candidate.TransactionType,
                    Amount = candidate.Amount,
                    TransactionDate = transactionDate,
                    Details = candidate.Details,
                    IsTransfer = null
                });
            }

            return rows;
        }

        private static decimal CorrectLeadingRupeeMisread(
            OcrTextLine englishLine,
            Match englishMatch,
            decimal currentAmount,
            List<OcrTextLine> rupeeOcrTokens)
        {
            var rupeeToken = FindMatchingRupeeToken(englishLine, englishMatch, rupeeOcrTokens);
            if (rupeeToken == null)
                return currentAmount;

            var rupeeMatch = MobileTransactionRegex.Match(rupeeToken.Text);
            var englishAmountText = englishMatch.Groups["amount"].Value.Replace(",", string.Empty);
            var rupeeAmountText = rupeeMatch.Groups["amount"].Value.Replace(",", string.Empty);
            // Correct only when the second model identifies a currency glyph before the matching amount.
            if (englishAmountText.Length != rupeeAmountText.Length + 1
                || (!englishAmountText.StartsWith("2", StringComparison.Ordinal)
                    && rupeeToken.Confidence < 70f)
                || !englishAmountText.EndsWith(rupeeAmountText, StringComparison.Ordinal))
            {
                return currentAmount;
            }

            decimal rupeeAmount;
            return decimal.TryParse(
                rupeeAmountText,
                NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture,
                out rupeeAmount)
                ? rupeeAmount
                : currentAmount;
        }

        private static OcrTextLine FindMatchingRupeeToken(
            OcrTextLine englishLine,
            Match englishMatch,
            List<OcrTextLine> rupeeOcrTokens)
        {
            OcrTextLine closestToken = null;
            var closestDistance = int.MaxValue;
            var maxDistance = Math.Max(60, englishLine.Height * 2);

            foreach (var token in rupeeOcrTokens)
            {
                var match = MobileTransactionRegex.Match(token.Text);
                if (!match.Groups["sign"].Value.Equals(
                        englishMatch.Groups["sign"].Value,
                        StringComparison.Ordinal))
                {
                    continue;
                }

                var distance = Math.Abs(token.Top - englishLine.Top);
                if (distance <= maxDistance && distance < closestDistance)
                {
                    closestToken = token;
                    closestDistance = distance;
                }
            }

            return closestToken;
        }

        private static bool HasRupeeGlyphEvidence(string text, Match amountMatch)
        {
            var signEnd = amountMatch.Groups["sign"].Index + amountMatch.Groups["sign"].Length;
            var amountStart = amountMatch.Groups["amount"].Index;
            for (var index = signEnd; index < amountStart; index++)
            {
                var character = text[index];
                if (character == '\u20B9' || (character > 127 && char.IsLetter(character)))
                    return true;
            }

            return false;
        }

        private static bool TryParseMobileDate(string line, out DateTime transactionDate)
        {
            var match = MobileDateRegex.Match(line);
            if (!match.Success)
            {
                transactionDate = default(DateTime);
                return false;
            }

            var dateTimeText = match.Groups["day"].Value + " "
                + match.Groups["month"].Value + " "
                + match.Groups["year"].Value + " "
                + match.Groups["hour"].Value + ":"
                + match.Groups["minute"].Value + " "
                + match.Groups["ampm"].Value;
            var formats = new[] { "d MMM yyyy h:mm tt", "d MMM yyyy hh:mm tt", "d MMMM yyyy h:mm tt", "d MMMM yyyy hh:mm tt" };
            return DateTime.TryParseExact(
                dateTimeText,
                formats,
                CultureInfo.GetCultureInfo("en-US"),
                DateTimeStyles.None,
                out transactionDate);
        }

        private sealed class OcrTextLine
        {
            public string Text { get; set; }
            public int Top { get; set; }
            public int Height { get; set; }
            public float Confidence { get; set; }
        }

        private sealed class MobileTransactionCandidate
        {
            public OcrTextLine Line { get; set; }
            public string Details { get; set; }
            public decimal Amount { get; set; }
            public string TransactionType { get; set; }
        }

        public object ImportBudgetImageRows(List<BudgetImageImportRow> rows)
        {
            if (rows == null || rows.Count == 0)
                return new { success = false, message = "No recognized rows are available to insert." };
            if (rows.Count > 200)
                return new { success = false, message = "A maximum of 200 rows can be inserted at once." };

            for (var index = 0; index < rows.Count; index++)
            {
                var row = rows[index];
                if (row == null
                    || string.IsNullOrWhiteSpace(row.BankName)
                    || row.BankName.Length > 150
                    || row.Year < 1753
                    || row.Month < 1
                    || row.Month > 12
                    || row.TransactionDate.Equals(default(DateTime))
                    || string.IsNullOrWhiteSpace(row.TransactionType)
                    || !row.TransactionType.Equals("Debit", StringComparison.OrdinalIgnoreCase)
                        && !row.TransactionType.Equals("Credit", StringComparison.OrdinalIgnoreCase)
                    || row.Amount < 0
                    || row.Amount > 9999999999999999.99m
                    || decimal.Round(row.Amount, 2) != row.Amount
                    || row.TransactionDate.Year != row.Year
                    || row.TransactionDate.Month != row.Month)
                {
                    return new { success = false, message = "Row " + (index + 1) + " contains invalid or incomplete transaction data." };
                }
            }

            const string insertQuery = @"
                IF NOT EXISTS (
                    SELECT 1
                    FROM [dbo].[BudgetInitiate] WITH (UPDLOCK, HOLDLOCK)
                    WHERE [TransactionType] = @TransactionType
                      AND [Amount] = @Amount
                      AND [TransactionDate] = @TransactionDate
                      AND ISNULL([Details], N'') = ISNULL(@Details, N'')
                )
                BEGIN
                    INSERT INTO [dbo].[BudgetInitiate]
                        ([BankName], [Year], [Month], [TransactionType], [Amount], [TransactionDate], [Details], [IsTransfer], [CreatedTime])
                    VALUES
                        (@BankName, @Year, @Month, @TransactionType, @Amount, @TransactionDate, @Details, @IsTransfer, GETDATE());
                    SELECT 1;
                END
                ELSE
                    SELECT 0;";

            var insertedCount = 0;
            var duplicateCount = 0;
            using (var connection = new SqlConnection(_connectionString))
            {
                connection.Open();
                using (var transaction = connection.BeginTransaction())
                using (var command = new SqlCommand(insertQuery, connection, transaction))
                {
                    command.Parameters.Add("@BankName", SqlDbType.VarChar, 150);
                    command.Parameters.Add("@Year", SqlDbType.Int);
                    command.Parameters.Add("@Month", SqlDbType.Int);
                    command.Parameters.Add("@TransactionType", SqlDbType.VarChar, 20);
                    command.Parameters.Add("@Amount", SqlDbType.Decimal).Precision = 18;
                    command.Parameters["@Amount"].Scale = 2;
                    command.Parameters.Add("@TransactionDate", SqlDbType.DateTime);
                    command.Parameters.Add("@Details", SqlDbType.NVarChar, -1);
                    command.Parameters.Add("@IsTransfer", SqlDbType.Bit);

                    foreach (var row in rows)
                    {
                        command.Parameters["@BankName"].Value = row.BankName.Trim();
                        command.Parameters["@Year"].Value = row.Year;
                        command.Parameters["@Month"].Value = row.Month;
                        command.Parameters["@TransactionType"].Value =
                            row.TransactionType.Equals("Credit", StringComparison.OrdinalIgnoreCase) ? "Credit" : "Debit";
                        command.Parameters["@Amount"].Value = row.Amount;
                        command.Parameters["@TransactionDate"].Value = row.TransactionDate;
                        command.Parameters["@Details"].Value = (object)(row.Details ?? string.Empty);
                        command.Parameters["@IsTransfer"].Value = row.IsTransfer.HasValue
                            ? (object)row.IsTransfer.Value
                            : DBNull.Value;

                        if (Convert.ToInt32(command.ExecuteScalar(), CultureInfo.InvariantCulture) == 1)
                            insertedCount++;
                        else
                            duplicateCount++;
                    }

                    transaction.Commit();
                }
            }

            return new
            {
                success = true,
                inserted = insertedCount,
                duplicates = duplicateCount,
                message = "Process complete. Inserted: " + insertedCount + " row(s). Duplicates skipped: " + duplicateCount + " row(s)."
            };
        }

        public object DeleteBudgetInitiate(int id)
        {
            try
            {
                using (var connection = new SqlConnection(_connectionString))
                {
                    connection.Open();
                    using (var command = new SqlCommand("SELECT IsTransfer FROM BudgetInitiate WHERE Id=@Id", connection))
                    {
                        command.Parameters.AddWithValue("@Id", id);
                        var result = command.ExecuteScalar();
                        if (result != DBNull.Value && Convert.ToBoolean(result))
                            return new { success = false, message = "Can't be deleted as it has already been transferred." };
                    }
                    using (var command = new SqlCommand("DELETE FROM BudgetInitiate WHERE Id=@Id", connection))
                    {
                        command.Parameters.AddWithValue("@Id", id);
                        command.ExecuteNonQuery();
                    }
                    return new { success = true };
                }
            }
            catch (Exception ex)
            {
                LogErrorDetails(ex, "ImportController", "DeleteBudgetInitiate");
                return new { success = false, message = ex.Message };
            }
        }
    }
}
