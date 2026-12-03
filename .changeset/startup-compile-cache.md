---
'sf-orglens': patch
---

The command line starts faster: it asks Node.js to keep the code it compiled in its cache in the temporary folder of
the system (`node-compile-cache`), so that the next start does not compile it again. `NODE_DISABLE_COMPILE_CACHE=1`
turns the cache off.
