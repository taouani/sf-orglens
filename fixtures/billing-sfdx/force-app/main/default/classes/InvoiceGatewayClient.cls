/**
 * Asks the status page of the billing gateway whether it answers, through a helper that sends a request.
 */
public with sharing class InvoiceGatewayClient {
    public static Integer heartbeat() {
        return send('https://status.billing-gateway.example.com/heartbeat').getStatusCode();
    }

    private static HttpResponse send(String address) {
        HttpRequest request = new HttpRequest();
        request.setEndpoint(address);
        request.setMethod('GET');
        return new Http().send(request);
    }
}
