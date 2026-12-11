/**
 * Queries invoices through a helper that gives back the list of their fields, or a whole query of them, as a flag of
 * its call chooses: a query that puts the list into a text of its own never reads the whole query as a list of fields
 * (decision record 0173).
 */
public with sharing class InvoiceColumns {
    public static String columnsOf(Boolean wholeQuery) {
        String columns = 'Id, Status__c';
        if (wholeQuery) {
            return 'SELECT ' + columns + ' FROM Invoice__c';
        }
        return columns;
    }

    public static List<SObject> openInvoices() {
        return Database.query(columnsOf(true) + ' WHERE Status__c != null');
    }

    public static List<SObject> invoicesWithAmounts() {
        return Database.query('SELECT ' + columnsOf(false) + ', Amount__c FROM Invoice__c');
    }
}
