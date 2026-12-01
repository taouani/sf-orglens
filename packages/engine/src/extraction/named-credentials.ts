/**
 * What a named credential says (decision record 0097): the external credential it signs in with.
 *
 * A named credential of the newer kind holds its settings as parameters, and the one of the type `Authentication`
 * names the external credential. Each parameter that names one is read, whatever its type. A named credential of the
 * older kind holds its address and its sign-in itself and names no external credential. Nothing else is read: no
 * certificate and no authentication provider.
 */
import { Reader, type ElementReading } from './objects.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/** What the element of a named credential says. */
export function readNamedCredential(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);
  for (const parameter of childrenOf(element, 'namedCredentialParameters')) {
    reader.name(childOf(parameter, 'externalCredential'), (at) => ({
      form: 'component',
      type: 'ExternalCredential',
      at,
      via: 'credential',
    }));
  }
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
