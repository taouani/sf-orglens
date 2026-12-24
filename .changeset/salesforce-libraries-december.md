---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The engine uses `@salesforce/core` 9.8.3, `@salesforce/source-deploy-retrieve` 13.18.0 and `undici` 8.14.1, where it
used 9.6.0, 13.13.0 and 8.13.1. The new `@salesforce/core` binds a login to a private key, which has a note of its own.
The new `@salesforce/source-deploy-retrieve` changes how it merges the entries of a profile that it converts for a
deploy, which OrgLens does not do: OrgLens reads a profile as before. It also knows more types, none of which is
analysed. A folder of `computeApps` is now a component of the type `ComputeApp`, where its files could not be placed and
made the snapshot partial. So are the files of `AppContainer`, `CommunicationSubscription`,
`CommSubscriptionChannelType` and `EngagementChannelType`, and the JSON files of 17 types of Data 360 in a folder
`d360`, such as `DataStream` and `DataGraph`. The file `.meta.json` beside one of those is still placed in no component.
A file below `enrichments/aiGeneratedDescriptions` of an object is now a component of the type
`CustomObject.PilotAIGeneratedDescriptionEnrichment`, which no key can hold, so the analysis has the error `KEY_INVALID`
for it, where it had an error for the file of the object before. With such a file, `orglens impact` and `orglens access`
look for a component named by its name alone in the other types, where the new library would have made them fail with
`KEY_INVALID`. The new `undici` fixes thirteen vulnerabilities. OrgLens and `@jsforce/jsforce-node`, through which the
Salesforce libraries talk to an org, use its `fetch`, `Agent` and `ProxyAgent`, and were not checked against each fix.
These versions were tested against the mock org of the tests and on files written for the purpose, not against an org.
