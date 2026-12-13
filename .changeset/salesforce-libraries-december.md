---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The engine uses `@salesforce/core` 9.6.2, `@salesforce/source-deploy-retrieve` 13.15.2 and `undici` 8.14.1, where it
used 9.6.0, 13.13.0 and 8.13.1. The new `@salesforce/core` changes the versions of two libraries it uses and writes its
schemas of the definition of a scratch org and of a project again. The new `@salesforce/source-deploy-retrieve` knows
two more types, `ComputeApp` and `CustomObject.PilotAIGeneratedDescriptionEnrichment`, and merges the entries of a
profile in another way. OrgLens was not tried with files of the two new types. The new `undici` fixes thirteen
vulnerabilities. OrgLens uses its `fetch`, `Agent` and `ProxyAgent`, and was not checked against each fix. These
versions were tested against the mock org of the tests, not against an org.
