# Import `BudgetInitiate` rows from a table screenshot

The Import Initiate page can read either a SQL Server results-grid screenshot or a phone banking-app transaction list, let the user review and correct the recognized transaction rows, and insert confirmed rows into `[dbo].[BudgetInitiate]`.

The feature uses local Tesseract OCR; uploaded images are not sent to an external OCR service. It runs the existing OCR pass and a locally enhanced pass (grayscale conversion, conditional upscaling, and adaptive thresholding), then selects the pass that recognizes more transaction-like rows, using OCR confidence to break ties. OCR is still a prediction, especially for currency amounts, so review and correct every row before insertion. The feature does not construct or execute SQL from recognized text. Insertions use typed SQL parameters, and duplicate rows are skipped using the same transaction type, amount, transaction date, and details comparison as the existing bulk import.

## Target table mapping

| Screenshot column | Insert behavior |
| --- | --- |
| `Id` | Omitted; SQL Server generates the identity value |
| `BankName` | Read from a SQL grid or supplied in the Bank name field for phone photos |
| `Year` | Imported; must match `TransactionDate` |
| `Month` | Imported; must match `TransactionDate` |
| `TransactionType` | `Debit` or `Credit` |
| `Amount` | Decimal with up to two fractional digits |
| `TransactionDate` | Imported as a SQL `datetime` |
| `Details` | Imported as Unicode text |
| `IsTransfer` | Read from a SQL grid; left `NULL` (pending) for phone photos |
| `CreatedTime` | Set to `GETDATE()` by SQL Server |

## Package and OCR data

The classic .NET Framework 4.8 project references NuGet package `Tesseract` version `5.2.0` from `packages.config` and `HBManager.csproj`. Restore the solution's NuGet packages before building.

The English and Hindi language models are included at `App_Data\tessdata\eng.traineddata` and `App_Data\tessdata\hin.traineddata`. The phone-list reader uses the Hindi model as a second local OCR pass to help distinguish the rupee symbol from a leading digit. Keep both models in the deployed application's `App_Data\tessdata` folder. Tesseract requires the native libraries included by the NuGet package; the project imports its `Tesseract.targets` file to copy those libraries into the build output.

## Using the feature

1. Open **Import Initiate** and choose **Import from Photo**.
2. Select a clear screenshot or phone photo (up to 5 MB). For a phone photo, enter the bank name if it is not already selected in the Bank filter.
3. Choose **Read Photo**. OCR looks for either grid rows or transaction cards. For phone photos, positive amounts are treated as credits, negative amounts as debits, and the transaction name is used as `Details`.
4. Review and correct each recognized row. Lines that look like transaction rows but could not be parsed are reported and are not inserted.
5. Choose **Insert Reviewed Rows**. The server validates the values, inserts them in a transaction using parameterized SQL, skips duplicates, and refreshes the grid.

OCR results are predictions, so verify all values before inserting. The generated `Id` and `CreatedTime` are not copied from the screenshot.

## Supported screenshot layout

The reader supports the SQL Server results grid shown in the accompanying example and phone banking-app lists where each transaction has a name/amount line followed by a date/time line. It ignores the SSMS row-number gutter and `Id`, and recognizes English `Debit`/`Credit` labels or signed amounts plus common date formats. Clear, uncropped images produce the best results. Glare, clipped transactions, or OCR mistakes can cause rows to be skipped or values to be misread, so review every row before insertion.
