/**
 * The form for new dealers on the company website sends its content here.
 */
@RestResource(urlMapping='/dealer-application')
global with sharing class DealerApplicationApi {
    private static final Set<String> DEALER_KINDS = new Set<String>{ 'Sales_Partner', 'Workshop_Partner' };

    global class Answer {
        global Boolean received;
        global String applicationNo;
        global String message;
    }

    @HttpPost
    global static Answer takeApplication(String firmName, String firmEmail, String dealerKind) {
        if (String.isBlank(firmName) || String.isBlank(firmEmail)) {
            return refuse('The name and the email address of the firm are needed.');
        }
        if (dealerKind == null || !DEALER_KINDS.contains(dealerKind)) {
            return refuse('The kind of dealer is not known.');
        }

        Dealer_Application__c application = new Dealer_Application__c(
            Firm_Name__c = firmName.trim(),
            Firm_Email__c = firmEmail.trim(),
            Dealer_Kind__c = dealerKind,
            Applied_Through__c = 'Company_Website',
            Application_State__c = 'Just_In'
        );
        try {
            insert application;
        } catch (DmlException e) {
            return refuse(e.getDmlMessage(0));
        }

        Answer result = new Answer();
        result.received = true;
        result.applicationNo = [SELECT Name FROM Dealer_Application__c WHERE Id = :application.Id].Name;
        return result;
    }

    private static Answer refuse(String message) {
        if (RestContext.response != null) {
            RestContext.response.statusCode = 400;
        }
        Answer result = new Answer();
        result.received = false;
        result.message = message;
        return result;
    }
}
