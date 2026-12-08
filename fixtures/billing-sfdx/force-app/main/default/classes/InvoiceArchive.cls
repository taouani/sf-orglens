/**
 * Archives invoices whatever records the user can see. A class that shares calls it.
 */
public without sharing class InvoiceArchive {
    public class Entry {
        public Id invoiceId;
        public Decimal amount;
    }

    public with sharing class Tally {
        public Integer archived = 0;
    }

    public static List<Entry> archive(Set<Id> invoiceIds) {
        List<Entry> entries = new List<Entry>();
        for (Invoice__c invoice : [SELECT Id, Amount__c FROM Invoice__c WHERE Id IN :invoiceIds WITH SYSTEM_MODE]) {
            Entry entry = new Entry();
            entry.invoiceId = invoice.Id;
            entry.amount = invoice.Amount__c;
            entries.add(entry);
        }
        return entries;
    }

    // The notice of an archive is a custom label, and the page of an invoice a Visualforce page.
    public static String notice() {
        return Label.Overdue_Notice;
    }

    public static PageReference detail(Id invoiceId) {
        PageReference link = Page.InvoiceDetail;
        link.getParameters().put('id', invoiceId);
        return link;
    }
}
