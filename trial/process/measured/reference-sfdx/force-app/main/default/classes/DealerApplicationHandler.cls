/**
 * Starts the checks of a new application. The rows of Check_Plan__c say which checks a kind of dealer needs.
 * It runs without sharing, because the user of the website creates applications too.
 */
public without sharing class DealerApplicationHandler {
    private static final String DEALER_QUEUE = 'Dealer_Desk';

    public static void startChecks(List<Dealer_Application__c> applications) {
        Set<String> kinds = new Set<String>();
        for (Dealer_Application__c application : applications) {
            kinds.add(application.Dealer_Kind__c);
        }
        Map<String, List<Check_Plan__c>> plans = plansOf(kinds);
        Map<String, Id> queues = queuesOf(plans);

        List<Dealer_Check__c> checks = new List<Dealer_Check__c>();
        List<Dealer_Application__c> changes = new List<Dealer_Application__c>();
        for (Dealer_Application__c application : applications) {
            if (application.Application_State__c != 'Just_In') {
                continue;
            }
            Dealer_Application__c change = new Dealer_Application__c(Id = application.Id, OwnerId = queues.get(DEALER_QUEUE));
            List<Check_Plan__c> plan = plans.get(application.Dealer_Kind__c);
            if (plan != null) {
                checks.addAll(checksOf(application, plan, queues));
                change.Application_State__c = 'In_Checks';
            }
            changes.add(change);
        }
        insert checks;
        update changes;
    }

    /** One check for each row of the plan. The first one can be done at once, the others wait. */
    private static List<Dealer_Check__c> checksOf(Dealer_Application__c application, List<Check_Plan__c> plan, Map<String, Id> queues) {
        List<Dealer_Check__c> checks = new List<Dealer_Check__c>();
        for (Check_Plan__c row : plan) {
            checks.add(
                new Dealer_Check__c(
                    Dealer_Application__c = application.Id,
                    Check_No__c = row.Check_No__c,
                    Check_Kind__c = row.Check_Kind__c,
                    Check_State__c = checks.isEmpty() ? 'Check_Open' : 'Check_Waiting',
                    OwnerId = queues.get(row.Check_Queue__c)
                )
            );
        }
        return checks;
    }

    private static Map<String, List<Check_Plan__c>> plansOf(Set<String> kinds) {
        Map<String, List<Check_Plan__c>> plans = new Map<String, List<Check_Plan__c>>();
        for (Check_Plan__c row : [
            SELECT Dealer_Kind__c, Check_No__c, Check_Kind__c, Check_Queue__c
            FROM Check_Plan__c
            WHERE Dealer_Kind__c IN :kinds
            ORDER BY Check_No__c
        ]) {
            if (!plans.containsKey(row.Dealer_Kind__c)) {
                plans.put(row.Dealer_Kind__c, new List<Check_Plan__c>());
            }
            plans.get(row.Dealer_Kind__c).add(row);
        }
        return plans;
    }

    private static Map<String, Id> queuesOf(Map<String, List<Check_Plan__c>> plans) {
        Set<String> names = new Set<String>{ DEALER_QUEUE };
        for (List<Check_Plan__c> plan : plans.values()) {
            for (Check_Plan__c row : plan) {
                names.add(row.Check_Queue__c);
            }
        }
        Map<String, Id> queues = new Map<String, Id>();
        for (Group queue : [SELECT Id, DeveloperName FROM Group WHERE Type = 'Queue' AND DeveloperName IN :names]) {
            queues.put(queue.DeveloperName, queue.Id);
        }
        return queues;
    }
}
