/**
 * What the trigger on Waiver__c does: it gives a new waiver its first stage.
 */
public with sharing class WaiverMoves {
    public static final String STAGE_LODGED = 'Lodged';

    public static void arrive(List<Waiver__c> waivers) {
        for (Waiver__c waiver : waivers) {
            if (waiver.Waiver_Stage__c == null) {
                waiver.Waiver_Stage__c = STAGE_LODGED;
            }
        }
    }
}
