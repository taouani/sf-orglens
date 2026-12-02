trigger DiscountTrigger on Discount__c (before insert) {
    for (Discount__c discount : Trigger.new) {
        if (discount.Percent__c == null) {
            discount.Percent__c = 0;
        }
    }
}
