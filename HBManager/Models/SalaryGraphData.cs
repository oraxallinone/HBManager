namespace HBManager.Models
{
    public class SalaryGraphData
    {
        public string SalaryMonth { get; set; }
        public decimal? GrossSalary { get; set; }
        public decimal? TotalExpenses { get; set; }
        public decimal? NonSavingExpn { get; set; }
        public decimal? TotalSavings { get; set; }
        public bool IsQuaterly { get; set; }
    }
}
