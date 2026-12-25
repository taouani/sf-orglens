/**
 * Takes the answers that sales and the planners of the fleet give in the component loanDecision.
 */
public with sharing class LoanDecisionController {
    /** The role that decides on a loan in each state. In any other state there is nothing to decide. */
    private static final Map<String, String> ROLE_OF_STATE = new Map<String, String>{
        'With_Sales' => 'Regional_Sales_Lead',
        'With_Fleet' => 'Service_Planner'
    };

    @AuraEnabled
    public static void decide(Id loanId, Boolean saysYes, String note) {
        Machine_Loan__c loan = [SELECT Id, Loan_State__c FROM Machine_Loan__c WHERE Id = :loanId FOR UPDATE];
        checkPerson(loan.Loan_State__c);

        loan.Loan_Note__c = note;
        if (saysYes != true) {
            loan.Loan_State__c = 'Not_Lent';
        } else if (loan.Loan_State__c == 'With_Sales') {
            loan.Loan_State__c = 'With_Fleet';
            loan.OwnerId = fleetQueue();
        } else {
            loan.Loan_State__c = 'Set_Aside';
        }
        update loan;
    }

    private static void checkPerson(String state) {
        String role = ROLE_OF_STATE.get(state);
        if (role == null) {
            throw problem('There is nothing to decide on this loan.');
        }
        User person = [SELECT Id, UserRole.DeveloperName FROM User WHERE Id = :UserInfo.getUserId()];
        if (person.UserRole?.DeveloperName != role) {
            throw problem('Only the role ' + role.replace('_', ' ') + ' decides on this loan now.');
        }
    }

    private static Id fleetQueue() {
        return [SELECT Id FROM Group WHERE Type = 'Queue' AND DeveloperName = 'Loan_Fleet_Desk' LIMIT 1].Id;
    }

    private static AuraHandledException problem(String message) {
        AuraHandledException error = new AuraHandledException(message);
        error.setMessage(message);
        return error;
    }
}
