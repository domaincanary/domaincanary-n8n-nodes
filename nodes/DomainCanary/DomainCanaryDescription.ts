/** The package version. A test holds it equal to the version in the package manifest. */
export const PACKAGE_VERSION = "0.2.0";

/** All actions use this origin. */
export const API_ORIGIN = "https://domaincanary.com";

/** The node's documentation, on the public repository. */
export const DOCS_URL = "https://github.com/domaincanary/domaincanary-n8n-nodes#readme";

/** The sentence under the node's name in the nodes panel. */
export const NODE_SUMMARY = "Check email authentication, test SPF changes, and manage domains";

export const EMPTY_DOMAIN = "Enter a domain name, like example.com.";
export const NOT_A_DOMAIN = "Enter a valid domain, email address, or web address.";
export const KEY_REQUIRED = "Select a DomainCanary API credential with paid access.";
export const EMPTY_KEY = "Enter your API key in the DomainCanary API credential.";

/** One entry in an options list. */
export interface PropertyOption {
  name: string;
  value: string;
  action?: string;
  description?: string;
}

/** One field in the node's panel. */
export interface Property {
  displayName: string;
  name: string;
  type: "options" | "string";
  default: string;
  noDataExpression?: boolean;
  required?: boolean;
  typeOptions?: { rows: number };
  placeholder?: string;
  description?: string;
  options?: PropertyOption[];
  displayOptions?: { show: { resource?: string[]; operation?: string[] } };
}

/**
 * The domain shape the API accepts, matching the API's check: dotted labels ending in a
 * letters-only or punycode top-level domain.
 */
const DOMAIN =
  /^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/** The text as a lowercase ASCII domain, or null when it is anything more or less than one. */
function domainOnly(text: string): string | null {
  const host = text.replace(/\.+$/, "");
  // A character that could start another part of an address means this is not a bare host.
  if (!host || /[\s/?#@:[\]\\%<>"',;]/.test(host)) return null;
  // The URL parser turns an internationalized name into its punycode form, as DNS stores it.
  const url = `http://${host}/`;
  if (!URL.canParse(url)) return null;
  const ascii = new URL(url).hostname;
  return DOMAIN.test(ascii) ? ascii : null;
}

/**
 * The domain inside what a user typed, or null when there is none. People paste whatever they
 * have to hand: an email address from a form, a link from a browser, a sender from a mail
 * header. Each of these holds one domain, and the API is sent that domain and nothing else.
 *
 * An email address's local part may hold almost any character, `/`, `?`, `#` and a quoted `@`
 * included (RFC 5322), so the domain is whatever follows the last `@`, and it must be a whole
 * domain. Anything that is not one, a fragment of an address included, returns null and is never
 * sent.
 */
export function domainFrom(input: string): string | null {
  let text = input.trim();
  // A sender from a mail header, as in `Service Desk <support@example.com>`.
  const angle = text.match(/<([^<>]*)>$/);
  if (angle) text = angle[1].trim();
  if (/^mailto:/i.test(text)) {
    // RFC 6068 percent-encodes a ? inside the address, so the first one starts the headers.
    text = text.slice("mailto:".length).split("?", 1)[0];
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    // A link: the URL parser finds the host past any user name, and before any port or path.
    if (!URL.canParse(text)) return null;
    return domainOnly(new URL(text).hostname);
  }
  const at = text.lastIndexOf("@");
  if (at >= 0) return domainOnly(text.slice(at + 1));
  // A bare host, perhaps with a port or a path after it, as in `example.com:8443/status`.
  return domainOnly(text.split(/[/?#]/, 1)[0].replace(/:\d*$/, ""));
}

/** What every request carries: the API's origin and a name for the node in its logs. */
export const REQUEST_DEFAULTS = {
  baseURL: API_ORIGIN,
  headers: {
    Accept: "application/json",
    "User-Agent": `n8n-nodes-domaincanary/${PACKAGE_VERSION}`,
  },
};

/** The fields in the node's panel, in the order n8n shows them. */
export const PROPERTIES: Property[] = [
  {
    displayName: "Resource",
    name: "resource",
    type: "options",
    noDataExpression: true,
    options: [{ name: "Domain", value: "domain" }],
    default: "domain",
  },
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["domain"] } },
    options: [
      {
        name: "Add",
        value: "addDomains",
        action: "Add domains",
        description: "Add domains to your DomainCanary account for monitoring on a paid plan",
      },
      {
        name: "Bulk Check",
        value: "bulkCheck",
        action: "Bulk check",
        description: "Check DMARC, SPF, and DKIM for up to 200 domains on a paid plan",
      },
      {
        name: "Check",
        value: "check",
        action: "Check domain",
        description: "Check a domain's email authentication for free and list what to fix",
      },
      {
        name: "Check an SPF Change",
        value: "spfPreflight",
        action: "Check an SPF change",
        description:
          "Test an SPF change for free. Add an API key to check senders in your verified domain's recent DMARC reports.",
      },
      {
        name: "Get Records to Publish",
        value: "getRecords",
        action: "Get records to publish",
        description: "Get the DNS records to publish for a monitored domain on a paid plan",
      },
      {
        name: "List",
        value: "listDomains",
        action: "List domains",
        description: "List the domains in the account that owns the API key",
      },
    ],
    default: "check",
  },
  {
    displayName: "Domain",
    name: "domain",
    type: "string",
    required: true,
    default: "",
    placeholder: "e.g. example.com",
    description:
      "Domain to look up. You can also paste an email address, a mail sender, or a web link.",
    displayOptions: { show: { operation: ["check", "spfPreflight", "getRecords"] } },
  },
  {
    displayName: "Proposed SPF Record",
    name: "record",
    type: "string",
    required: true,
    default: "",
    placeholder: "e.g. v=spf1 include:_spf.google.com -all",
    description: "Full SPF record to test before you publish it",
    displayOptions: { show: { operation: ["spfPreflight"] } },
  },
  {
    displayName: "Domains",
    name: "domains",
    type: "string",
    typeOptions: { rows: 4 },
    required: true,
    default: "",
    placeholder: "e.g. example.com, example.org",
    description:
      "Enter up to 200 domains separated by commas, spaces, or new lines, or pass an array. Duplicates and any leading www prefix are removed.",
    displayOptions: { show: { operation: ["bulkCheck"] } },
  },
  {
    displayName: "Domains",
    name: "domains",
    type: "string",
    typeOptions: { rows: 4 },
    required: true,
    default: "",
    placeholder: "e.g. example.com, example.org",
    description:
      "Submit up to 100 names at a time. We add domains to your account up to your plan's limit, dropping any leading www prefix.",
    displayOptions: { show: { operation: ["addDomains"] } },
  },
  {
    displayName: "Group",
    name: "group",
    type: "string",
    default: "",
    description:
      "Optional group name on the Business plan and up, up to 80 characters. DomainCanary creates it if it's new.",
    displayOptions: { show: { operation: ["addDomains"] } },
  },
];
