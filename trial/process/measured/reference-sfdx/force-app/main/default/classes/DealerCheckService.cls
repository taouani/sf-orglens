/**
 * Moves an application on when one of its checks is done: to the next check, or to the end.
 */
public without sharing class DealerCheckService {
    public static void moveOn(List<Dealer_Check__c> checks, Map<Id, Dealer_Check__c> before) {
        Set<Id> passed = new Set<Id>();
        Set<Id> notPassed = new Set<Id>();
        for (Dealer_Check__c check : checks) {
            if (check.Check_State__c == before.get(check.Id).Check_State__c) {
                continue;
            }
            if (check.Check_State__c == 'Check_Passed') {
                passed.add(check.Dealer_Application__c);
            } else if (check.Check_State__c == 'Check_Not_Passed') {
                notPassed.add(check.Dealer_Application__c);
            }
        }
        passed.removeAll(notPassed);
        if (!notPassed.isEmpty()) {
            turnAway(notPassed);
        }
        if (!passed.isEmpty()) {
            openNextOrAdmit(passed);
        }
    }

    private static void turnAway(Set<Id> applicationIds) {
        List<Dealer_Application__c> applications = [
            SELECT Id
            FROM Dealer_Application__c
            WHERE Id IN :applicationIds AND Application_State__c = 'In_Checks'
        ];
        for (Dealer_Application__c application : applications) {
            application.Application_State__c = 'Turned_Away';
        }
        update applications;
    }

    private static void openNextOrAdmit(Set<Id> applicationIds) {
        List<Dealer_Check__c> toOpen = new List<Dealer_Check__c>();
        List<Dealer_Application__c> toAdmit = new List<Dealer_Application__c>();
        for (Dealer_Application__c application : [
            SELECT
                Id,
                Firm_Name__c,
                Dealer_Kind__c,
                (
                    SELECT Id, Check_State__c
                    FROM Dealer_Checks__r
                    WHERE Check_State__c IN ('Check_Waiting', 'Check_Open')
                    ORDER BY Check_No__c
                )
            FROM Dealer_Application__c
            WHERE Id IN :applicationIds AND Application_State__c = 'In_Checks'
        ]) {
            List<Dealer_Check__c> left = application.Dealer_Checks__r;
            if (left.isEmpty()) {
                toAdmit.add(application);
            } else if (left[0].Check_State__c == 'Check_Waiting') {
                toOpen.add(new Dealer_Check__c(Id = left[0].Id, Check_State__c = 'Check_Open'));
            }
        }
        update toOpen;
        admit(toAdmit);
    }

    private static void admit(List<Dealer_Application__c> applications) {
        List<Account> dealers = new List<Account>();
        for (Dealer_Application__c application : applications) {
            dealers.add(
                new Account(
                    Name = application.Firm_Name__c,
                    Dealer_Kind__c = application.Dealer_Kind__c,
                    Dealer_Since__c = Date.today()
                )
            );
        }
        insert dealers;

        List<Dealer_Application__c> changes = new List<Dealer_Application__c>();
        for (Integer i = 0; i < applications.size(); i++) {
            changes.add(
                new Dealer_Application__c(
                    Id = applications[i].Id,
                    Application_State__c = 'Admitted',
                    Dealer_Account__c = dealers[i].Id
                )
            );
        }
        update changes;
    }
}
