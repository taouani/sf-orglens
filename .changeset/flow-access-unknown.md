---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Where the retrieve of the access components of a snapshot of an org holds a flow without its definition, because the
source leaves `FlowDefinition` out or the definition did not come back, the new warning `FLOW_ACCESS_UNKNOWN` names the
profiles that came back, which may lack their access to the flow, and the flows. An impact answer that holds one of
those flows counts it and is not complete, and for `--outgoing` one that holds a profile. Decision record 0129 has the
details.
