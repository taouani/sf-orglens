/**
 * Counts the lines of invoices by the status of their invoice. A line has a field of the same name, which the query
 * does not read.
 */
public with sharing class InvoiceLineTally {
    public static List<AggregateResult> byInvoiceStatus() {
        return [
            SELECT Invoice__r.Status__c, COUNT(Id)
            FROM Invoice_Line__c
            GROUP BY Invoice__r.Status__c
        ];
    }
}
