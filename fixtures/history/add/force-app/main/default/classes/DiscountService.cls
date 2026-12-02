/**
 * The discount of an invoice.
 */
public with sharing class DiscountService {
    public static Decimal percentOf(Id discountId) {
        Discount__c discount = [SELECT Percent__c FROM Discount__c WHERE Id = :discountId];
        return discount.Percent__c;
    }

    public static void apply(Invoice__c invoice, Id discountId) {
        invoice.Discount__c = discountId;
    }
}
