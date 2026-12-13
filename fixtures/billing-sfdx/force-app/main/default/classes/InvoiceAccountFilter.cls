/**
 * Queries the records of an account through a helper that picks the field that leads to the account by the object it
 * is handed: each object has a field of its own, and a query of one object never names the field of another (decision
 * record 0170).
 */
public with sharing class InvoiceAccountFilter {
    public static String pathToAccount(String whichObject) {
        if (whichObject == 'Invoice__c') {
            return 'Account__c';
        } else if (whichObject == 'Invoice_Line__c') {
            return 'Invoice__r.Account__c';
        }
        return 'Id';
    }

    public static List<SObject> rowsOfAccount(String whichObject, Id holderId) {
        return Database.query(
            'SELECT Id FROM ' + whichObject + ' WHERE ' + pathToAccount(whichObject) + ' = :holderId'
        );
    }

    public static List<SObject> invoicesOfAccount(Id holderId) {
        return rowsOfAccount('Invoice__c', holderId);
    }

    public static List<SObject> linesOfAccount(Id holderId) {
        return rowsOfAccount('Invoice_Line__c', holderId);
    }

    public static Integer countOfAccount(Id holderId) {
        return rowsOfAccount('Account', holderId).size();
    }
}
