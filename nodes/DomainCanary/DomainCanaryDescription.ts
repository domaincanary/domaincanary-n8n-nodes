/**
 * What the DomainCanary node shows in n8n and the one request it sends.
 *
 * The node is declarative: n8n reads these properties, builds the request from the routing on the
 * selected operation and sends it. The only code that runs is `checkDomainRequest`, which turns
 * whatever the user typed into a bare domain and puts it in the path.
 *
 * This file imports nothing, not even types from n8n-workflow, so its tests run under Deno with no
 * packages installed. The types below are the slice of n8n's own that this file fills in. The
 * node class assigns these values to n8n's real types, so a field that does not fit fails the
 * TypeScript build there.
 */

/** The package version. A test holds it equal to the version in the package manifest. */
export const PACKAGE_VERSION = "0.1.0";

/** The free API the node calls. It takes no key and no account. */
export const API_ORIGIN = "https://domaincanary.com";

/** The node's own documentation, on the public repository. */
export const DOCS_URL = "https://github.com/domaincanary/n8n-nodes-domaincanary#readme";

/** The sentence under the node's name in the nodes panel. */
export const NODE_SUMMARY = "Check a domain's DMARC, SPF and DKIM records and list what to fix";

/** The message a user sees when the domain field is empty once its expression has run. */
export const EMPTY_DOMAIN = "Enter a domain to check, as in example.com.";

/** The message a user sees when the field holds no domain. Nothing is sent to the API then. */
export const NOT_A_DOMAIN = "The Domain field holds no domain, so the node sent nothing to the " +
  "API. Enter a domain such as example.com, or an email address or a link that contains one.";

/** The part of n8n's execution context that `checkDomainRequest` reads. */
export interface ParameterReader {
  getNodeParameter(name: string): unknown;
}

/** n8n's preSend hook: it gets the request n8n built and returns the one to send. */
export type PreSend = <T extends { url: string }>(this: ParameterReader, options: T) => Promise<T>;

/** The routing fields this node sets on an operation. */
export interface Routing {
  request?: { method?: "GET"; url?: string; qs?: Record<string, string> };
  send?: { preSend?: PreSend[] };
}

/** One entry in an options list. */
export interface PropertyOption {
  name: string;
  value: string;
  action?: string;
  description?: string;
  routing?: Routing;
}

/** One field in the node's panel. */
export interface Property {
  displayName: string;
  name: string;
  type: "options" | "string";
  default: string;
  noDataExpression?: boolean;
  required?: boolean;
  placeholder?: string;
  description?: string;
  options?: PropertyOption[];
  displayOptions?: { show: { resource?: string[]; operation?: string[] } };
}

/**
 * The domain shape the API accepts, the same as its own check: dotted labels ending in a
 * letters-only or punycode top-level domain.
 */
const DOMAIN =
  /^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/** The text as a lowercase ASCII domain, or null when it is anything more or less than one. */
function domainOnly(text: string): string | null {
  const host = text.replace(/\.+$/, "");
  // A character that could start another part of an address means this is not a bare host.
  if (!host || /[\s/?#@:[\]\\%<>"',;]/.test(host)) return null;
  // The URL parser turns an internationalised name into its punycode form, as DNS stores it.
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

/** Puts the domain from the Domain field into the request path, or stops before sending. */
export const checkDomainRequest: PreSend = function (options) {
  const value = this.getNodeParameter("domain");
  const typed = typeof value === "string" ? value : value == null ? "" : String(value);
  if (!typed.trim()) return Promise.reject(new Error(EMPTY_DOMAIN));
  const domain = domainFrom(typed);
  if (!domain) return Promise.reject(new Error(NOT_A_DOMAIN));
  options.url = `/c/${encodeURIComponent(domain)}`;
  return Promise.resolve(options);
};

/** What every request carries: the API's origin and a name for the node in its logs. */
export const REQUEST_DEFAULTS = {
  baseURL: API_ORIGIN,
  headers: {
    Accept: "application/json",
    "User-Agent": `n8n-nodes-domaincanary/${PACKAGE_VERSION}`,
  },
};

const ON_CHECK = { show: { resource: ["domain"], operation: ["check"] } };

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
        name: "Check",
        value: "check",
        action: "Check domain",
        description: "Check a domain's email authentication and list what to fix",
        routing: {
          request: { method: "GET", url: "/c/", qs: { format: "json" } },
          send: { preSend: [checkDomainRequest] },
        },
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
    description: "The domain to check. If you paste an email address or a web address, the node " +
      "checks the domain in it.",
    displayOptions: ON_CHECK,
  },
];
