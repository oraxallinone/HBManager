namespace HBManager.Models
{
    public sealed class ClientErrorReport
    {
        public string ExceptionType { get; set; }
        public string Message { get; set; }
        public string StackTrace { get; set; }
        public string CorrelationId { get; set; }
    }
}
