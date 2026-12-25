/**
 * The controller of the page Lodge_A_Dispute: a billing clerk writes down what a customer says is wrong.
 */
public with sharing class LodgeADisputeController {
    public Dispute__c dispute { get; set; }

    public LodgeADisputeController() {
        dispute = new Dispute__c();
    }

    public PageReference lodge() {
        dispute.Dispute_Status__c = 'Lodged';
        insert dispute;
        return new ApexPages.StandardController(dispute).view();
    }
}
