trigger InvoiceLineLimit on Invoice_Line__c (before insert) {
    if (Trigger.new.size() > 200) {
        Trigger.new[0].Status__c.addError('Too many lines at once.');
    }
}
