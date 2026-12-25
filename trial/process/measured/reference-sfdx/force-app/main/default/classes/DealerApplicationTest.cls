/**
 * Follows an application from the website or from paper to its end.
 */
@IsTest
private class DealerApplicationTest {
    @TestSetup
    static void makePlan() {
        insert new List<Check_Plan__c>{
            new Check_Plan__c(Plan_Code__c = 'T-1', Dealer_Kind__c = 'Sales_Partner', Check_No__c = 1, Check_Kind__c = 'Trade_References', Check_Queue__c = 'Dealer_Desk'),
            new Check_Plan__c(Plan_Code__c = 'T-2', Dealer_Kind__c = 'Sales_Partner', Check_No__c = 2, Check_Kind__c = 'Solvency', Check_Queue__c = 'Credit_Desk')
        };
    }

    private static Dealer_Application__c onPaper() {
        Dealer_Application__c application = new Dealer_Application__c(
            Firm_Name__c = 'Test Firm',
            Dealer_Kind__c = 'Sales_Partner',
            Applied_Through__c = 'On_Paper'
        );
        insert application;
        return application;
    }

    private static List<Dealer_Check__c> readChecks() {
        return [SELECT Id, Check_State__c, Check_Kind__c, Owner.Name FROM Dealer_Check__c ORDER BY Check_No__c];
    }

    private static void answer(Integer place, String state) {
        update new Dealer_Check__c(Id = readChecks()[place].Id, Check_State__c = state);
    }

    private static Dealer_Application__c read() {
        return [SELECT Application_State__c, Applied_Through__c, Owner.Name, Dealer_Account__c, Dealer_Account__r.Dealer_Kind__c FROM Dealer_Application__c];
    }

    @IsTest
    static void websiteCreatesAnApplication() {
        RestContext.response = new RestResponse();
        DealerApplicationApi.Answer result = DealerApplicationApi.takeApplication('Test Firm', 'firm@example.com', 'Sales_Partner');
        Assert.isTrue(result.received);
        Assert.isNotNull(result.applicationNo);
        Assert.areEqual('Company_Website', read().Applied_Through__c);
    }

    @IsTest
    static void websiteGetsARefusal() {
        RestContext.response = new RestResponse();
        Assert.isFalse(DealerApplicationApi.takeApplication('', 'firm@example.com', 'Sales_Partner').received);
        Assert.isFalse(DealerApplicationApi.takeApplication('Test Firm', 'firm@example.com', 'Reseller').received);
        Assert.areEqual(400, RestContext.response.statusCode);
    }

    @IsTest
    static void planGivesTheChecks() {
        onPaper();
        Assert.areEqual('In_Checks', read().Application_State__c);
        Assert.areEqual('Dealer Desk', read().Owner.Name);
        List<Dealer_Check__c> checks = readChecks();
        Assert.areEqual(2, checks.size());
        Assert.areEqual('Check_Open', checks[0].Check_State__c);
        Assert.areEqual('Check_Waiting', checks[1].Check_State__c);
        Assert.areEqual('Credit Desk', checks[1].Owner.Name);
    }

    @IsTest
    static void everyCheckPassedAdmitsTheFirm() {
        onPaper();
        answer(0, 'Check_Passed');
        Assert.areEqual('Check_Open', readChecks()[1].Check_State__c);
        answer(1, 'Check_Passed');
        Dealer_Application__c application = read();
        Assert.areEqual('Admitted', application.Application_State__c);
        Assert.areEqual('Sales_Partner', application.Dealer_Account__r.Dealer_Kind__c);
    }

    @IsTest
    static void checkNotPassedTurnsTheFirmAway() {
        onPaper();
        answer(0, 'Check_Not_Passed');
        Assert.areEqual('Turned_Away', read().Application_State__c);
        Assert.areEqual('Check_Waiting', readChecks()[1].Check_State__c);
    }
}
