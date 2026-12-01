---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

The analysis reads callouts and named credentials. Where the address that `setEndpoint` of a request of Apex is given
begins with `callout:`, the member refers to the named credential whose name follows, `probable`, with the `via`
`credential`. The address is followed as every text of Apex is, through constants, methods and records of custom
metadata types, and from each call of a method that is handed it. Where its beginning or the start of the name is not
known, the warning `PATH_NOT_FOLLOWED` says so, with the new value `credential` of `details.endsAt`, and bears only on
an answer that holds a named credential. A named credential refers to what it signs in or connects with: an external
credential, an authentication provider, a certificate or an outbound network connection. `NamedCredential` is among the
types an answer counts as read: answers no longer name it as not analysed. The cross-check counts both kinds of pair
under the new reason `credential` of `notReported`, since the Dependency API of the test org reports neither. The
coverage counts a named credential of an address among the names in texts. Nothing of an external credential is read. An
analysis written by an older version has none of this until the snapshot is analysed again (`orglens analyse`). Decision
record 0097 has the details.
