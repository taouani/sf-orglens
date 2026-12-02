import { LightningElement, api, wire } from 'lwc';
import { getRecord, getFieldValue } from 'lightning/uiRecordApi';
import PERCENT_FIELD from '@salesforce/schema/Discount__c.Percent__c';

export default class DiscountBadge extends LightningElement {
    @api recordId;

    @wire(getRecord, { recordId: '$recordId', fields: [PERCENT_FIELD] })
    discount;

    get label() {
        return `${getFieldValue(this.discount.data, PERCENT_FIELD)} %`;
    }
}
