/**
 * What a record of a custom metadata type says (decision record 0065): the type it is a record of, the fields of
 * the type it gives a value, and the values that can be names.
 *
 * A record is a file of its own, such as `Billing_Rule.Default.md-meta.xml`, of the type `Billing_Rule__mdt`. It
 * names its type only in its name, and each field it gives a value in an element `values`. What a value names
 * depends on its field, which a file of the type defines: an object or a field where the field is a relationship
 * to the definition of one, a record of another type where it is a relationship to that type, and maybe a field
 * where it is a text. So the reader hands over every value that can be a name, with all values of the record, and
 * `raw-references.ts` decides once every file was read.
 */
import { foldName } from '../core/keys.ts';
import { Reader, type ElementReading } from './objects.ts';
import { textOf } from './values.ts';
import { attributeOf, childOf, childrenOf, XSI_NAMESPACE, type XmlDocument, type XmlElement } from './xml.ts';

/** The type the file gives a value, without its prefix: `string` of `xsd:string`. `undefined` where it gives none. */
const typeOf = (value: XmlElement): string | undefined => {
  const type = attributeOf(value, 'type', XSI_NAMESPACE)?.value.value.trim();
  return type?.slice(type.indexOf(':') + 1);
};

/**
 * Whether a value is a text by its file: one of `xsd:string`, or of no type. A value the file gives another type, as
 * `xsd:boolean` or `xsd:double`, names nothing, also where the snapshot holds no file of its field (issue 86).
 */
const isText = (value: XmlElement): boolean => (typeOf(value) ?? 'string') === 'string';

/**
 * What the element of a record says. `type` is the name of the custom metadata type the record is of, with its
 * suffix: `Billing_Rule__mdt`.
 */
export function readRecord(document: XmlDocument, element: XmlElement, type: string): ElementReading {
  const reader = new Reader(document);
  // The file never names its type. The reference stands at the name of the root element.
  const { line, column } = document.place(element.start + 1 + element.name.length - element.local.length);
  reader.references.push({ form: 'object', at: { name: type, line, column }, via: 'record-of' });
  // The value of each field of the record, by the folded name of the field. It is filled while the values are
  // read, and every value of the record holds it, so that each can be resolved with all the others.
  const record = new Map<string, string>();
  // The fields that are given two values that differ, or a value and none. The first value is the value of the
  // field, as before.
  const twice = new Set<string>();
  // The fields that an element gives no value.
  const empty = new Set<string>();
  // The fields whose value, the first where a file gives two, the file gives the type `xsd:string`. Where no file
  // that was read defines the field, nothing else says that it holds a text (decision record 0224).
  const asText = new Set<string>();
  // The fields whose value, the first again, the file gives no type. Of a field that no file defines, nothing says
  // whether such a value is a text.
  const noType = new Set<string>();
  for (const one of childrenOf(element, 'values')) {
    // A field without a value gives nothing. Salesforce writes an element for each field a record leaves out, and
    // the public codebases hold such elements with a value that is nil. They are no reference.
    const value = childOf(one, 'value');
    const text = textOf(value);
    if (text === null) {
      const left = textOf(childOf(one, 'field'));
      if (left !== null) empty.add(foldName(left));
      continue;
    }
    const field = reader.nameAt(childOf(one, 'field'));
    if (field === null) continue;
    reader.references.push({ form: 'path', start: type, names: [field], kind: 'references', via: 'listed-field' });
    const folded = foldName(field.name);
    const first = record.get(folded);
    const typed = value !== null && typeOf(value) === 'string';
    if (first === undefined) {
      record.set(folded, text);
      if (typed) asText.add(folded);
      else if (value !== null && typeOf(value) === undefined) noType.add(folded);
    } else if (first !== text) twice.add(folded);
    const names = value !== null && isText(value) ? reader.namesIn(value) : null;
    if (names !== null) {
      const of = { start: type, field: field.name, names, record, typed };
      reader.references.push({ form: 'record-value', ...of, via: 'value' });
    }
  }
  for (const field of empty) if (record.has(field)) twice.add(field);
  const none = new Set([...empty].filter((field) => !record.has(field)));
  return {
    attrs: {},
    facts: null,
    references: reader.references,
    unread: reader.unread,
    formulas: [],
    values: record,
    ...(twice.size === 0 ? {} : { twice }),
    ...(none.size === 0 ? {} : { none }),
    ...(asText.size === 0 ? {} : { asText }),
    ...(noType.size === 0 ? {} : { noType }),
  };
}
