/**
 * Runs the active assignment rule for a case, which a flow does not do by itself.
 */
public without sharing class CaseRoutingAction {
    public class Request {
        @InvocableVariable(label='Case' description='The id of the case to route' required=true)
        public Id faultToRoute;
    }

    @InvocableMethod(label='Route Case' description='Runs the active assignment rule for a case' category='Case')
    public static void route(List<Request> requests) {
        Database.DMLOptions options = new Database.DMLOptions();
        options.assignmentRuleHeader.useDefaultRule = true;
        options.optAllOrNone = true;

        List<Case> cases = new List<Case>();
        for (Request request : requests) {
            cases.add(new Case(Id = request.faultToRoute));
        }
        Database.update(cases, options);
    }
}
