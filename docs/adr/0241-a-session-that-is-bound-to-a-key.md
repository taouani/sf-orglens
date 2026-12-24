# 0241. A session that is bound to a key is sent with a proof

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (found while a new version of the Salesforce library was taken, with the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0031](0031-logins-and-the-home-folder.md), in what the library reads for a login of the Salesforce CLI, and
  in the requests it makes when it renews one

## Context

From version 9.8 on, the Salesforce library (`@salesforce/core`) binds a new login to a private key (DPoP, RFC 9449).
It makes the key on the machine, keeps it in the keychain of the system or in `.sfdx/dpop/<name>.key`, and writes the
name of the key into the login file. The library does so for a login in the browser and for one with a key of a job,
unless it is told not to, so a release of the Salesforce CLI with that version writes such logins. A login that was
made before stays as it is.

Salesforce accepts a session that is bound to a key only with a proof: a short text, signed with the key, that names
the method and the address of one request and the session it goes with. Every request needs a new one. The org can ask
for a text of its own in the proof. It then refuses the request with `use_dpop_nonce` and sends the text in the header
`DPoP-Nonce`.

The library adds the proof to the requests it sends itself. OrgLens sends its requests to the Metadata API, the Tooling
API and the REST API itself (records 0032, 0045 and 0085), with the session that the library holds. So with version
9.6.2 of the library, OrgLens could not use such a login at all, and with a newer one it could log in and then read
nothing.

This was read in the code of the library. It was not tried on an org.

## Decision

1. **What sends the requests of OrgLens adds the proof.** It asks the connection of the library for it, once for each
   request that is sent (`getAuthHeaders`, `withProof` of `sources/org-http.ts`). To the REST API and the Tooling API
   the proof goes in the header `DPoP`, and the session with the scheme `DPoP`. The Metadata API reads the session from
   the message, and the proof from the element `DpopProofHeader` behind it, as the library writes it. A message can be
   older than the session, where another request has renewed the session since, so the session that the proof is for is
   written into the message too. OrgLens reads no key and signs nothing.
2. **A session that is not bound to a key is sent as before.** Nothing of its requests changes.
3. **Where the org asks for a text of its own, the request is sent once more**, with the text, and within the time limit
   of the first. The library is told the text, also where an accepted answer brings a new one, and the next proof holds
   it. An org that then asks again has refused the request. While another request renews the session, the library gives
   no proof for a while. The request then waits for the proof of the new session, and does not go out without one.
4. **A login whose key is gone, or that names no key, is the error `LOGIN_FAILED` with the reason `SESSION_EXPIRED`**,
   which says to log in again. The library says of the first that a file is missing, which OrgLens would have taken for
   a failure to reach the org.
5. **A request is given up after two renewals.** The library renews the session and sends the request again as often as
   the org refuses it, without an end where the org refuses the renewed session too. That could happen before, and a
   bound session gives it two more causes: an org that goes on asking for a text with the status 401, and a login that
   the Salesforce CLI made again with another key while OrgLens reads. The request then fails as one whose session has
   expired. The first request of a login, which the client of the library sends itself, has the same limit
   (`limitedTransport`).
6. **The login with a key from the environment stays as it is.** OrgLens makes that exchange itself (record 0031), asks
   for no bound session and gets none. An app in an org that is set to demand a proof refuses that login, with
   `JWT_REJECTED`, whose hint names that setting.
7. **`@salesforce/core` is 9.8.3 and `@salesforce/source-deploy-retrieve` 13.18.0.** After it has renewed a login, the
   library now asks for the versions of the org before its first query, and no longer sends that query to version 51.0.
   Where a version is set for the Salesforce CLI (`org-api-version` or `SF_ORG_API_VERSION`), it sends both queries to
   that one, and asks for the versions only where the org does not have it. Record 0031 says so. `web-tree-sitter` is
   not taken along: it is held at the version the grammar of Apex is built for (record 0083), and Dependabot is told to
   leave it alone.
8. **What `@salesforce/source-deploy-retrieve` warns of is not printed.** The new version warns of a JSON file in a
   folder that has the name of a type of Data 360, and where nothing listens to its warnings, the library writes them to
   the terminal, past what OrgLens writes. OrgLens says itself which files it places in no component.

## Consequences

- OrgLens can use the logins that newer releases of the Salesforce CLI write.
- The mock org of the tests can bind a session, and the token that renews it, to a key. It then checks the signature,
  the method, the address, the session and the text of every proof, and takes none twice. The library signs only for an
  address that begins with `https`, which the mock org is not, so the tests hand it the address with `https` and the
  mock org expects that.
- For the time of a command, the text of the org is kept in memory. OrgLens does not write it into the login file. The
  library does when it renews the login.

Not verified, and stated as such:

- A real org. What Salesforce answers to a request without a proof, whether it asks for a text of its own, and that an
  app can demand a proof are taken from the code of the library.
- The key in the keychain of macOS, Linux or Windows. The tests use the file.
