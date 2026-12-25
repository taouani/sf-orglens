@IsTest
private class CaseRoutingActionTest {
    @IsTest
    static void safetyRiskGoesToTheSafetyDesk() {
        Case fault = new Case(Subject = 'Smoke from the motor', Safety_Risk__c = true, Service_Cover__c = 'Full_Service');
        insert fault;

        CaseRoutingAction.Request request = new CaseRoutingAction.Request();
        request.faultToRoute = fault.Id;
        CaseRoutingAction.route(new List<CaseRoutingAction.Request>{ request });

        Assert.areEqual('Safety Desk', [SELECT Owner.Name FROM Case WHERE Id = :fault.Id].Owner.Name);
    }
}
