@IsTest
private class DealerTurnoverJobTest {
    @IsTest
    static void turnoverGivesTheGrade() {
        List<Account> dealers = new List<Account>();
        for (Integer i = 0; i < 3; i++) {
            dealers.add(new Account(Name = 'Test Dealer ' + i, Dealer_Kind__c = 'Sales_Partner', Dealer_Since__c = Date.today()));
        }
        insert dealers;
        insert new List<Opportunity>{
            new Opportunity(Name = 'Test 1', AccountId = dealers[0].Id, StageName = 'Closed Won', CloseDate = Date.today(), Amount = 500000),
            new Opportunity(Name = 'Test 2', AccountId = dealers[1].Id, StageName = 'Closed Won', CloseDate = Date.today(), Amount = 100000)
        };

        Test.startTest();
        new DealerTurnoverJob().execute((SchedulableContext) null);
        Test.stopTest();

        dealers = [SELECT Turnover_This_Year__c, Dealer_Grade__c FROM Account WHERE Id IN :dealers ORDER BY Name];
        Assert.areEqual('Gold_Dealer', dealers[0].Dealer_Grade__c);
        Assert.areEqual('Silver_Dealer', dealers[1].Dealer_Grade__c);
        Assert.areEqual('Basic_Dealer', dealers[2].Dealer_Grade__c);
        Assert.areEqual(0, dealers[2].Turnover_This_Year__c);
    }
}
