using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;

namespace HBManager.Models
{
    public class Budget
    {
        public int Id { get; set; }
        public int Year { get; set; }
        public int Month { get; set; }
        public DateTime? SpendDate { get; set; }
        public string SpendDateText { get; set; }
        public decimal Amount { get; set; }
        /// <summary>Actual incoming amount from tblMonthIn (ReferenceId = Budget.Id).</summary>
        public decimal? AmountIn { get; set; }
        public string Details { get; set; }
        public string BankName { get; set; }
        public int? G1 { get; set; }
        public int? G2 { get; set; }
        public int? G3 { get; set; }
        public int? G4 { get; set; }
        public DateTime CreatedTime { get; set; }
        public bool? IsVerified { get; set; }
    }
}