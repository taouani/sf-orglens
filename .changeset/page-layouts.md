---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A page layout is read. A layout refers to what it shows: the fields of its sections, of the related content, of the mini
view and the highlights of a console (`listed-field`), the related lists of lookup fields with their columns and the
field they are sorted by (`related-list`, `listed-field`, `sort`), the lookup fields whose records it shows, among them
the field through which a related list shows a column of another object (`related-record`), the custom buttons and links
(`button`), the quick actions (`action`), and the Visualforce pages, s-controls and canvas apps it holds
(`layout-item`). An answer about a field now holds the layouts that show it, and behind each the profiles that assign
it. For a delete of the field a layout is `reached`, since Salesforce takes a field off every layout that shows it. For
a delete of a button, a link, a quick action or a page, a layout that names it is `unknown`, so `--fail-on unknown` can
end with `3` where it ended with `0`. The object that a related list of Salesforce shows is not guessed: a custom column
of such a list is the warning `PATH_NOT_FOLLOWED`, and a custom button of it `NAME_NOT_READ`. `Layout` is of the logic
tier now, so a layout that an org lists and does not hand out is an error of the snapshot, `exclude_types` can no longer
leave the type out, and the rows that the Dependency API reports from a layout are compared. A snapshot that an earlier
version analysed holds no reference of a layout until `orglens analyse` reads it again (decision record 0228).
