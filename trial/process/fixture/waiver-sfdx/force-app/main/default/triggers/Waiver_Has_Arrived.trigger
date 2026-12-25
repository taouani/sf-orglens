/**
 * A waiver starts as lodged, whether the screen flow made it or it arrived another way.
 */
trigger Waiver_Has_Arrived on Waiver__c (before insert) {
    WaiverMoves.arrive(Trigger.new);
}
