/**
 * Reads and writes invoices with the access of the user, in each way Apex offers, and archives them through a class
 * that does not share.
 */
public with sharing class InvoiceAccess {
    public static List<Invoice__c> enforced() {
        return [SELECT Id, Amount__c FROM Invoice__c WITH SECURITY_ENFORCED];
    }

    public static List<Invoice__c> stripped() {
        return (List<Invoice__c>) Security.stripInaccessible(
            AccessType.READABLE,
            [SELECT Id, Due_Date__c FROM Invoice__c]
        ).getRecords();
    }

    public static void saveStripped(List<Invoice__c> invoices) {
        SObjectAccessDecision decision = Security.stripInaccessible(AccessType.UPDATABLE, invoices);
        List<Invoice__c> writable = (List<Invoice__c>) decision.getRecords();
        update writable;
    }

    public static List<Invoice__c> checked() {
        if (!Schema.sObjectType.Invoice__c.isAccessible()) {
            return new List<Invoice__c>();
        }
        return [SELECT Id, Paid_Date__c FROM Invoice__c];
    }

    public static void insertChecked(Invoice__c invoice) {
        if (Schema.sObjectType.Invoice__c.isCreateable()) {
            insert invoice;
        }
    }

    public static List<Invoice__c> checkedOnAnotherObject() {
        if (!Schema.sObjectType.Account.isAccessible()) {
            return new List<Invoice__c>();
        }
        return [SELECT Id, Region__c FROM Invoice__c];
    }

    public static Boolean canReadTaxCodes() {
        return Schema.sObjectType.Tax_Code__c.isAccessible();
    }

    public static List<Tax_Code__c> checkedInAnotherMethod() {
        if (!canReadTaxCodes()) {
            return new List<Tax_Code__c>();
        }
        return [SELECT Id, Rate__c FROM Tax_Code__c];
    }

    public static void removeLines(List<Invoice_Line__c> lines) {
        Database.delete(lines, true, AccessLevel.USER_MODE);
    }

    public static Integer archive(Set<Id> invoiceIds) {
        return InvoiceArchive.archive(invoiceIds).size();
    }
}
