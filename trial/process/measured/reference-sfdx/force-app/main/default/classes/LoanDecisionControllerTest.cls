@IsTest
private class LoanDecisionControllerTest {
    /** The person who runs the test gets the role that decides. */
    private static void takeRole(String nameToFind) {
        UserRole role = [SELECT Id FROM UserRole WHERE DeveloperName = :nameToFind];
        System.runAs(new User(Id = UserInfo.getUserId())) {
            update new User(Id = UserInfo.getUserId(), UserRoleId = role.Id);
        }
    }

    private static Id loanIn(String state) {
        Account customer = new Account(Name = 'Test Warehouse');
        insert customer;
        Floor_Machine__c machine = new Floor_Machine__c(Serial_No__c = 'T-3', Loan_Fleet__c = true);
        insert machine;
        Machine_Loan__c loan = new Machine_Loan__c(
            Customer_Account__c = customer.Id,
            Floor_Machine__c = machine.Id,
            Loan_Purpose__c = 'Customer_Trial',
            Loan_State__c = state
        );
        insert loan;
        return loan.Id;
    }

    private static Machine_Loan__c read(Id loanId) {
        return [SELECT Loan_State__c, Loan_Note__c, Owner.Name FROM Machine_Loan__c WHERE Id = :loanId];
    }

    @IsTest
    static void yesOfSalesGoesToTheFleet() {
        takeRole('Regional_Sales_Lead');
        Id loanId = loanIn('With_Sales');
        LoanDecisionController.decide(loanId, true, 'A big customer');
        Machine_Loan__c loan = read(loanId);
        Assert.areEqual('With_Fleet', loan.Loan_State__c);
        Assert.areEqual('Loan Fleet Desk', loan.Owner.Name);
        Assert.areEqual('A big customer', loan.Loan_Note__c);
    }

    @IsTest
    static void yesOfThePlannerSetsTheMachineAside() {
        takeRole('Service_Planner');
        Id loanId = loanIn('With_Fleet');
        LoanDecisionController.decide(loanId, true, null);
        Assert.areEqual('Set_Aside', read(loanId).Loan_State__c);
    }

    @IsTest
    static void noEndsTheLoan() {
        takeRole('Service_Planner');
        Id loanId = loanIn('With_Fleet');
        LoanDecisionController.decide(loanId, false, 'No van is free');
        Assert.areEqual('Not_Lent', read(loanId).Loan_State__c);
    }

    @IsTest
    static void anotherRoleCannotDecide() {
        takeRole('Service_Planner');
        for (String state : new List<String>{ 'With_Sales', 'Handed_Over' }) {
            Id loanId = loanIn(state);
            try {
                LoanDecisionController.decide(loanId, true, null);
                Assert.fail('This role has nothing to decide here.');
            } catch (AuraHandledException e) {
                Assert.areEqual(state, read(loanId).Loan_State__c);
            }
        }
    }
}
