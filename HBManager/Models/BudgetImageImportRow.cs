using System;

namespace HBManager.Models
{
    public class BudgetImageImportRow
    {
        public string BankName { get; set; }
        public int Year { get; set; }
        public int Month { get; set; }
        public string TransactionType { get; set; }
        public decimal Amount { get; set; }
        public DateTime TransactionDate { get; set; }
        public string Details { get; set; }
        public bool? IsTransfer { get; set; }
    }
}
