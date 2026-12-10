---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org retrieves every translation the org lists again after the profiles and permission sets, in
retrieves of their own, with the objects, labels, value sets, actions, report types and other components it can
translate, and keeps what comes back in the place of what its chunk gave (decision record 0161). A translation that does
not come back, or comes back without the object or the set of values it translates, keeps what its chunk gave, and the
new warning `TRANSLATIONS_INCOMPLETE` names it. The note `ACCESS_RETRIEVED` counts the
translations (`translations`, `translationsHeld`, `translationsWhole`), and the progress of the step `access` counts them
too. `retrieveDependent` of `orglens compare` counts only the types of which a side may still hold a translation as its
chunk gave it.
