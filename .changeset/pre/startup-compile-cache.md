---
'sf-orglens': patch
---

The command line starts faster from the second command on: it asks Node.js to keep the code it compiled in a folder
of the user (`sf-orglens/compile-cache` in `%LOCALAPPDATA%` on Windows, in `~/Library/Caches` on macOS and in
`$XDG_CACHE_HOME` or `~/.cache` elsewhere), and reads it from there instead of compiling it again. The first command
after an install or an update writes the cache and is slower. `NODE_DISABLE_COMPILE_CACHE=1` turns the cache off, and
`NODE_COMPILE_CACHE` names another folder for it.
