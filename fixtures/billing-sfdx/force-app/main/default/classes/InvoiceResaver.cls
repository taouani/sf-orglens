/**
 * Saves the invoices again, so that their rules and flows run once more, through a query the code writes as a text.
 */
public with sharing class InvoiceResaver {
    public static Integer resaveAll() {
        List<SObject> invoices = Database.query('SELECT Id FROM Invoice__c LIMIT 200');
        update invoices;
        return invoices.size();
    }
}
