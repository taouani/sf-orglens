/**
 * Runs a query for each record of a custom metadata type: of the object that one field of the record names, for the
 * field that another field of the same record names. The field of one record never goes with the object of another
 * (decision record 0171).
 */
public with sharing class BillingRuleRows {
    public static void rowsByRule() {
        for (Billing_Rule__mdt rule : Billing_Rule__mdt.getAll().values()) {
            Database.query('SELECT ' + rule.Field_Name__c + ' FROM ' + rule.From_Object__c);
        }
    }
}
