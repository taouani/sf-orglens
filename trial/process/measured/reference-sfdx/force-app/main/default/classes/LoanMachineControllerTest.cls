@IsTest
private class LoanMachineControllerTest {
    @TestSetup
    static void makeData() {
        insert new Account(Name = 'Test Hospital');
        insert new List<Floor_Machine__c>{
            new Floor_Machine__c(Serial_No__c = 'T-1', Machine_Line__c = 'Scrubber', Loan_Fleet__c = true),
            new Floor_Machine__c(Serial_No__c = 'T-2', Machine_Line__c = 'Vacuum', Loan_Fleet__c = false)
        };
    }

    private static Account customer() {
        return [SELECT Id FROM Account LIMIT 1];
    }

    private static Floor_Machine__c machine(String serialNo) {
        return [SELECT Id FROM Floor_Machine__c WHERE Serial_No__c = :serialNo];
    }

    private static Machine_Loan__c ask(String purpose) {
        Id loanId = LoanMachineController.askForLoan(customer().Id, machine('T-1').Id, purpose, Date.today(), Date.today().addDays(5), null);
        return [SELECT Loan_State__c, Owner.Name FROM Machine_Loan__c WHERE Id = :loanId];
    }

    @IsTest
    static void trialGoesToSales() {
        Machine_Loan__c loan = ask('Customer_Trial');
        Assert.areEqual('With_Sales', loan.Loan_State__c);
        Assert.areEqual('Regional Sales Desk', loan.Owner.Name);
    }

    @IsTest
    static void standInGoesToTheFleet() {
        Machine_Loan__c loan = ask('Stand_In');
        Assert.areEqual('With_Fleet', loan.Loan_State__c);
        Assert.areEqual('Loan Fleet Desk', loan.Owner.Name);
    }

    @IsTest
    static void onlyFreeMachinesOfTheFleetAreShown() {
        Assert.areEqual(1, LoanMachineController.freeMachines(Date.today(), Date.today().addDays(1)).size());
        ask('Stand_In');
        Assert.areEqual(0, LoanMachineController.freeMachines(Date.today().addDays(5), Date.today().addDays(9)).size());
        Assert.areEqual(1, LoanMachineController.freeMachines(Date.today().addDays(6), Date.today().addDays(9)).size());
    }

    @IsTest
    static void machineThatIsHeldIsRefused() {
        ask('Stand_In');
        try {
            ask('Customer_Trial');
            Assert.fail('The machine is held by the first loan.');
        } catch (AuraHandledException e) {
            Assert.isTrue(e.getMessage().contains('Another loan'), e.getMessage());
        }
    }

    @IsTest
    static void wrongInputIsRefused() {
        Integer refused = 0;
        try {
            LoanMachineController.freeMachines(Date.today(), Date.today().addDays(-1));
        } catch (AuraHandledException e) {
            refused++;
        }
        try {
            ask('Gift');
        } catch (AuraHandledException e) {
            refused++;
        }
        try {
            LoanMachineController.askForLoan(customer().Id, machine('T-2').Id, 'Stand_In', Date.today(), Date.today(), null);
        } catch (AuraHandledException e) {
            refused++;
        }
        Assert.areEqual(3, refused);
        Assert.areEqual(0, LoanMachineController.openFaults(customer().Id).size());
    }
}
