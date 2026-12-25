/**
 * What the component loanMachinePicker needs on the page of a customer: the machines of the loan fleet that are free,
 * and a new loan.
 */
public with sharing class LoanMachineController {
    private static final String TRIAL = 'Customer_Trial';
    private static final String STAND_IN = 'Stand_In';

    /** In these states a loan keeps its machine from being lent to somebody else. */
    private static final List<String> STATES_THAT_HOLD = new List<String>{
        'With_Sales',
        'With_Fleet',
        'Set_Aside',
        'Handed_Over'
    };

    /** The machines of the fleet that no loan holds on one of the days. */
    @AuraEnabled
    public static List<Floor_Machine__c> freeMachines(Date firstDay, Date lastDay) {
        checkDays(firstDay, lastDay);
        return [
            SELECT Id, Name, Serial_No__c, Machine_Line__c
            FROM Floor_Machine__c
            WHERE
                Loan_Fleet__c = TRUE
                AND Id NOT IN (
                    SELECT Floor_Machine__c
                    FROM Machine_Loan__c
                    WHERE
                        Loan_State__c IN :STATES_THAT_HOLD
                        AND Loan_From__c <= :lastDay
                        AND Loan_To__c >= :firstDay
                )
            ORDER BY Machine_Line__c, Name
            LIMIT 200
        ];
    }

    /** The faults of the customer that a stand-in can be lent for. */
    @AuraEnabled
    public static List<Case> openFaults(Id borrowerId) {
        return [
            SELECT Id, CaseNumber, Subject
            FROM Case
            WHERE AccountId = :borrowerId AND RecordType.DeveloperName = 'Fault_Report' AND IsClosed = FALSE
            ORDER BY CreatedDate DESC
            LIMIT 50
        ];
    }

    /**
     * Asks for a loan. Sales decides first whether a customer is worth a trial. A stand-in goes straight to the
     * planners of the fleet, because the customer cannot clean until it is there.
     */
    @AuraEnabled
    public static Id askForLoan(Id borrowerId, Id machineId, String purpose, Date firstDay, Date lastDay, Id faultCaseId) {
        checkDays(firstDay, lastDay);
        if (purpose != TRIAL && purpose != STAND_IN) {
            throw problem('Say whether the machine is for a trial or a stand-in.');
        }

        // The lock keeps two people from asking for one machine at the same moment.
        List<Floor_Machine__c> machines = [
            SELECT Id
            FROM Floor_Machine__c
            WHERE Id = :machineId AND Loan_Fleet__c = TRUE
            FOR UPDATE
        ];
        if (machines.isEmpty()) {
            throw problem('This machine is not one of the loan fleet.');
        }
        if (isHeld(machineId, firstDay, lastDay)) {
            throw problem('Another loan holds this machine on one of these days.');
        }

        Machine_Loan__c loan = new Machine_Loan__c(
            Customer_Account__c = borrowerId,
            Floor_Machine__c = machineId,
            Loan_Purpose__c = purpose,
            Loan_From__c = firstDay,
            Loan_To__c = lastDay
        );
        if (purpose == TRIAL) {
            loan.OwnerId = idOfQueue('Regional_Sales_Desk');
            loan.Loan_State__c = 'With_Sales';
        } else {
            loan.Fault_Case__c = faultCaseId;
            loan.OwnerId = idOfQueue('Loan_Fleet_Desk');
            loan.Loan_State__c = 'With_Fleet';
        }
        insert loan;
        return loan.Id;
    }

    private static Boolean isHeld(Id machineId, Date firstDay, Date lastDay) {
        Integer loans = [
            SELECT COUNT()
            FROM Machine_Loan__c
            WHERE
                Floor_Machine__c = :machineId
                AND Loan_State__c IN :STATES_THAT_HOLD
                AND Loan_From__c <= :lastDay
                AND Loan_To__c >= :firstDay
        ];
        return loans > 0;
    }

    private static void checkDays(Date firstDay, Date lastDay) {
        if (firstDay == null || lastDay == null || lastDay < firstDay) {
            throw problem('Enter a first day and a last day that is not before it.');
        }
    }

    private static Id idOfQueue(String nameToFind) {
        return [SELECT Id FROM Group WHERE Type = 'Queue' AND DeveloperName = :nameToFind LIMIT 1].Id;
    }

    private static AuraHandledException problem(String message) {
        AuraHandledException error = new AuraHandledException(message);
        error.setMessage(message);
        return error;
    }
}
