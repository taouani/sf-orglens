/**
 * What a named credential says (decision record 0097): the components it signs in or connects with.
 *
 * A named credential of the newer kind holds its settings as parameters: the one of the type `Authentication` names
 * the external credential, one of the type `ClientCertificate` a certificate, and one of the type
 * `OutboundNetworkConnection` the connection a request goes through. Each element of a parameter that names one of
 * these is read, whatever the type of the parameter. A named credential of the older kind holds its address and its
 * sign-in itself, and can name an authentication provider, a certificate, a certificate that signs a token and an
 * outbound network connection. These are the elements that the documentation of the Metadata API describes as naming
 * a component. `privateConnection`, which the Salesforce library declares and the documentation does not list, is
 * not read.
 */
import { Reader, type ElementReading } from './objects.ts';
import { childOf, childrenOf, type XmlDocument, type XmlElement } from './xml.ts';

/** The elements of a named credential of the older kind that name a component, with its type. */
const OF_THE_OLDER_KIND = [
  ['authProvider', 'AuthProvider'],
  ['certificate', 'Certificate'],
  ['jwtSigningCertificate', 'Certificate'],
  ['outboundNetworkConnection', 'OutboundNetworkConnection'],
] as const;

/** The elements of a parameter of a named credential of the newer kind that name a component, with its type. */
const OF_A_PARAMETER = [
  ['externalCredential', 'ExternalCredential'],
  ['certificate', 'Certificate'],
  ['outboundNetworkConnection', 'OutboundNetworkConnection'],
] as const;

/** What the element of a named credential says. */
export function readNamedCredential(document: XmlDocument, element: XmlElement): ElementReading {
  const reader = new Reader(document);
  const read = (parent: XmlElement, names: typeof OF_THE_OLDER_KIND | typeof OF_A_PARAMETER): void => {
    for (const [local, type] of names) {
      reader.name(childOf(parent, local), (at) => ({ form: 'component', type, at, via: 'credential' }));
    }
  };
  read(element, OF_THE_OLDER_KIND);
  for (const parameter of childrenOf(element, 'namedCredentialParameters')) read(parameter, OF_A_PARAMETER);
  return { attrs: {}, facts: null, references: reader.references, unread: reader.unread, formulas: reader.formulas };
}
