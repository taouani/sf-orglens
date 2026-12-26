trigger DealerCheckTrigger on Dealer_Check__c (after update) {
    DealerCheckService.moveOn(Trigger.new, Trigger.oldMap);
}
