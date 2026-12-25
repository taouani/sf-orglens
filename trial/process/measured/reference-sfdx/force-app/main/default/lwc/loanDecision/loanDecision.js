import { LightningElement, api, wire } from 'lwc';
import { getFieldValue, getRecord, notifyRecordUpdateAvailable } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import LOAN_STATE from '@salesforce/schema/Machine_Loan__c.Loan_State__c';
import decide from '@salesforce/apex/LoanDecisionController.decide';

const QUESTIONS = {
    With_Sales: 'Is this customer worth a trial?',
    With_Fleet: 'Is the machine fit to go out, and is a van free?'
};

export default class LoanDecision extends LightningElement {
    @api recordId;

    note = '';
    isAtWork = false;

    @wire(getRecord, { recordId: '$recordId', fields: [LOAN_STATE] })
    loan;

    get question() {
        return QUESTIONS[getFieldValue(this.loan.data, LOAN_STATE)];
    }

    handleNote(event) {
        this.note = event.detail.value;
    }

    handleYes() {
        this.send(true);
    }

    handleNo() {
        this.send(false);
    }

    async send(saysYes) {
        this.isAtWork = true;
        try {
            await decide({ loanId: this.recordId, saysYes, note: this.note });
            await notifyRecordUpdateAvailable([{ recordId: this.recordId }]);
            this.note = '';
            this.dispatchEvent(new ShowToastEvent({ title: 'Your decision is saved', variant: 'success' }));
        } catch (error) {
            this.dispatchEvent(
                new ShowToastEvent({ title: 'Your decision is not saved', message: error.body?.message, variant: 'error' })
            );
        } finally {
            this.isAtWork = false;
        }
    }
}
