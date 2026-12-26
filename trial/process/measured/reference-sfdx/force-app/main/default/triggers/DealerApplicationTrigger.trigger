trigger DealerApplicationTrigger on Dealer_Application__c (after insert) {
    DealerApplicationHandler.startChecks(Trigger.new);
}
