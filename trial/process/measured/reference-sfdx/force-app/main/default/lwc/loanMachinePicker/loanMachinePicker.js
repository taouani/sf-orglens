import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import freeMachines from '@salesforce/apex/LoanMachineController.freeMachines';
import openFaults from '@salesforce/apex/LoanMachineController.openFaults';
import askForLoan from '@salesforce/apex/LoanMachineController.askForLoan';

const STAND_IN = 'Stand_In';

export default class LoanMachinePicker extends LightningElement {
    @api recordId;

    purposes = [
        { label: 'A trial before the customer buys', value: 'Customer_Trial' },
        { label: 'A stand-in during a repair', value: STAND_IN }
    ];
    purpose;
    firstDay;
    lastDay;
    machines = [];
    machineId;
    faults = [];
    faultCaseId;
    hasSearched = false;
    isAtWork = false;

    get isStandIn() {
        return this.purpose === STAND_IN;
    }

    get hasMachines() {
        return this.machines.length > 0;
    }

    get cannotSearch() {
        return this.isAtWork || !this.purpose || !this.firstDay || !this.lastDay;
    }

    get cannotAsk() {
        return this.isAtWork || !this.machineId;
    }

    handlePurpose(event) {
        this.purpose = event.detail.value;
        this.clearMachines();
    }

    handleDay(event) {
        this[event.target.name] = event.detail.value;
        this.clearMachines();
    }

    handleMachine(event) {
        this.machineId = event.detail.value;
    }

    handleFault(event) {
        this.faultCaseId = event.detail.value;
    }

    async handleSearch() {
        this.isAtWork = true;
        try {
            const machines = await freeMachines({ firstDay: this.firstDay, lastDay: this.lastDay });
            this.machines = machines.map((machine) => ({
                label: `${machine.Machine_Line__c} ${machine.Serial_No__c ?? ''} (${machine.Name})`,
                value: machine.Id
            }));
            if (this.isStandIn) {
                const faults = await openFaults({ borrowerId: this.recordId });
                this.faults = faults.map((fault) => ({ label: `${fault.CaseNumber} ${fault.Subject}`, value: fault.Id }));
            }
            this.hasSearched = true;
        } catch (error) {
            this.tell('The machines cannot be shown', error.body?.message, 'error');
        } finally {
            this.isAtWork = false;
        }
    }

    async handleAsk() {
        this.isAtWork = true;
        try {
            await askForLoan({
                borrowerId: this.recordId,
                machineId: this.machineId,
                purpose: this.purpose,
                firstDay: this.firstDay,
                lastDay: this.lastDay,
                faultCaseId: this.isStandIn ? this.faultCaseId : null
            });
            this.tell('The loan is asked for', this.isStandIn ? 'The planners of the fleet decide next.' : 'A sales lead decides next.', 'success');
            this.clearMachines();
        } catch (error) {
            this.tell('The loan cannot be asked for', error.body?.message, 'error');
        } finally {
            this.isAtWork = false;
        }
    }

    clearMachines() {
        this.machines = [];
        this.machineId = undefined;
        this.faults = [];
        this.faultCaseId = undefined;
        this.hasSearched = false;
    }

    tell(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
