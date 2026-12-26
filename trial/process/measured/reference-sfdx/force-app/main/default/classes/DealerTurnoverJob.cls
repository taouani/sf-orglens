/**
 * Adds up every night what each dealer bought this year, and sets the grade that follows from it.
 */
public without sharing class DealerTurnoverJob implements Database.Batchable<SObject>, Schedulable {
    private static final Decimal GOLD_FROM = 500000;
    private static final Decimal SILVER_FROM = 100000;

    public void execute(SchedulableContext context) {
        Database.executeBatch(new DealerTurnoverJob());
    }

    public Database.QueryLocator start(Database.BatchableContext context) {
        return Database.getQueryLocator([SELECT Id FROM Account WHERE Dealer_Since__c != NULL]);
    }

    public void execute(Database.BatchableContext context, List<Account> dealers) {
        Map<Id, Decimal> turnover = new Map<Id, Decimal>();
        for (AggregateResult row : [
            SELECT AccountId dealer, SUM(Amount) total
            FROM Opportunity
            WHERE AccountId IN :dealers AND IsWon = TRUE AND CloseDate = THIS_YEAR
            GROUP BY AccountId
        ]) {
            turnover.put((Id) row.get('dealer'), (Decimal) row.get('total'));
        }
        for (Account dealer : dealers) {
            Decimal total = turnover.get(dealer.Id);
            dealer.Turnover_This_Year__c = total == null ? 0 : total;
            dealer.Dealer_Grade__c = gradeOf(dealer.Turnover_This_Year__c);
        }
        update dealers;
    }

    public void finish(Database.BatchableContext context) {
    }

    private static String gradeOf(Decimal total) {
        if (total >= GOLD_FROM) {
            return 'Gold_Dealer';
        }
        return total >= SILVER_FROM ? 'Silver_Dealer' : 'Basic_Dealer';
    }
}
