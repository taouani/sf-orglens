/**
 * What a report type says (decision records 0077 and 0252): the object it is built on, the child relationships it joins and
 * the fields it lists.
 *
 * A report type starts at its base object and joins a child relationship of it, and of each object it joins one
 * more, as deep as its `join` elements go. The reference of a join goes to the lookup field of the child object that
 * defines the relationship, as the answer key has it for a child relationship of a query. A field the report type
 * lists stands in a table, which names the base object and the joins that lead to the object of the field:
 * `Invoice__c.Lines__r`. The field can be a path through lookup fields, which a report type names by the field,
 * `Account__c.Tier__c`, where a formula names the relationship. A lookup field of Salesforce is named by its
 * relationship: `Owner` is the field `OwnerId`. One that can lead to records of several objects is named with the object
 * it is taken as, `WorkItem-Case.Subject`: the field `WorkItemId`, and the subject of the case it leads to.
 *
 * A join, and with it a part of a table, can also be the name of an object and of its lookup field, `Case$OwnerId`.
 * Where a join leads is said in `report-joins.ts`.
 *
 * Only the reading is done here. The names are resolved against the model of all objects, which exists only once
 * every file was read (`raw-references.ts`).
 */
import { foldName } from '../core/keys.ts';
import { lookupFieldOf, standardLookupField, type PathHint } from './model.ts';
import { Reader, type ElementReading } from './objects.ts';
import { relationshipOf } from './raw-references.ts';
import type { NameAt } from './values.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/** A join: a relationship, or an object and its lookup field, `Case$OwnerId`. */
const JOIN = /^[A-Za-z][A-Za-z0-9_]*(?:\$[A-Za-z][A-Za-z0-9_]*)?$/;
/** A name of a column: a field, or a lookup field with the object it is taken to lead to, `WorkItem-Case`. */
const COLUMN = /^([A-Za-z][A-Za-z0-9_]*)(?:-([A-Za-z][A-Za-z0-9_]*))?$/;

/** A name of a column, with what the model is to know of it. `last` is true for the name the column ends with. */
function columnName(at: NameAt, last: boolean): NameAt & PathHint {
  const [, name = at.name, leadsTo] = COLUMN.exec(at.name) ?? [];
  const relationship = relationshipOf(name);
  if (leadsTo !== undefined) {
    return last
      ? { ...at, name, resolveAs: lookupFieldOf(relationship) }
      : { ...at, name, asRelationship: relationship, leadsTo };
  }
  if (!last) return { ...at, asRelationship: relationship };
  const field = standardLookupField(name);
  return field === undefined ? at : { ...at, resolveAs: field };
}

/** What the element of a report type says. */
export function readReportType(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);
  const baseAt = reader.nameAt(childOf(element, 'baseObject'));
  if (baseAt !== null) reader.references.push({ form: 'object', at: baseAt, via: 'object' });
  const base = baseAt?.name ?? null;

  // Each join holds the next, which joins a child relationship of the object the one around it joins.
  const joins: string[] = [];
  for (let join = childOf(element, 'join'); join !== null && base !== null; join = childOf(join, 'join')) {
    const at = reader.nameAt(childOf(join, 'relationship'), JOIN);
    if (at === null) break;
    reader.references.push({ form: 'join', start: base, joins: [...joins], at, via: 'join' });
    joins.push(at.name);
  }

  for (const section of childrenOf(element, 'sections')) {
    for (const column of childrenOf(section, 'columns')) {
      const tableElement = childOf(column, 'table');
      const table = reader.pathOf(tableElement, JOIN);
      const names = reader.pathOf(childOf(column, 'field'), COLUMN);
      if (base === null || table === null || names === null) continue;
      const [first, ...through] = table;
      // A table starts at the base object. Any other is not read.
      if (first === undefined || foldName(first.name) !== foldName(base)) {
        reader.refuse(tableElement, 'start');
        continue;
      }
      const hinted = names.map((at, index) => columnName(at, index === names.length - 1));
      const joined = through.map((one) => one.name);
      reader.references.push({ form: 'column', start: base, joins: joined, names: hinted, via: 'listed-field' });
    }
  }
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
