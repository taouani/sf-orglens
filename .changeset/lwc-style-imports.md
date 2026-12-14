---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis reads the style sheets of a Lightning web component for what they import (decision record 0194). An
`@import 'c/name'` refers to the component `name`, with the origin `parser:javascript` and the `via` `import`, as an
import of its module does. A style sheet of the same bundle gives nothing, and an import of another namespace, of a name
not built like one or without a string is the warning `NAME_NOT_READ`. A style sheet counts as a file of the JavaScript
of its bundle in the coverage, and a component that holds only a style sheet is now read.
