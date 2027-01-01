import {
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
  NodeConnectionTypes,
  NodeOperationError,
  UserError,
} from "n8n-workflow";
import {
  DOCS_URL,
  domainFrom,
  EMPTY_DOMAIN,
  EMPTY_KEY,
  KEY_REQUIRED,
  NODE_SUMMARY,
  NOT_A_DOMAIN,
  PROPERTIES,
  REQUEST_DEFAULTS,
} from "./DomainCanaryDescription.ts";

function domainName(input: unknown): string {
  if (typeof input !== "string" || !input.trim()) throw new UserError(EMPTY_DOMAIN);
  const name = domainFrom(input);
  if (!name) throw new UserError(NOT_A_DOMAIN);
  return name;
}

function domainList(input: unknown, limit: number): string[] {
  const names = typeof input === "string" ? input.split(/[\s,]+/).filter(Boolean) : input;
  if (!Array.isArray(names) || !names.length || names.length > limit) {
    throw new UserError(`Enter 1 to ${limit} domains.`);
  }
  return names.map(domainName);
}

function requestFor(operation: string, read: (name: string) => unknown): IHttpRequestOptions {
  switch (operation) {
    case "check":
      return { method: "GET", url: `/c/${domainName(read("domain"))}`, qs: { format: "json" } };
    case "spfPreflight": {
      const record = read("record");
      if (typeof record !== "string" || !record.trim()) {
        throw new UserError("Enter the proposed SPF record.");
      }
      return {
        method: "POST",
        url: "/api/v1/spf-preflight",
        body: { domain: domainName(read("domain")), record: record.trim() },
      };
    }
    case "bulkCheck":
      return {
        method: "POST",
        url: "/api/v1/check",
        body: { domains: domainList(read("domains"), 200) },
      };
    case "listDomains":
      return { method: "GET", url: "/api/v1/domains" };
    case "addDomains": {
      const group = read("group");
      if (typeof group !== "string" || group.trim().length > 80) {
        throw new UserError("Group name must be 80 characters or fewer.");
      }
      const body: IDataObject = { domains: domainList(read("domains"), 100) };
      if (group.trim()) body.group = group.trim();
      return { method: "POST", url: "/api/v1/domains", body };
    }
    case "getRecords":
      return { method: "GET", url: `/api/v1/domains/${domainName(read("domain"))}/records` };
    default:
      throw new UserError("Select a DomainCanary operation.");
  }
}

function outputRows(operation: string, response: IDataObject): IDataObject[] {
  if (operation === "listDomains") return response.domains as IDataObject[];
  if (operation === "bulkCheck") {
    return (response.rows as IDataObject[]).map((row) => ({
      ...row,
      checked_at: response.checked_at,
    }));
  }
  return [response];
}

async function authenticate(
  this: IExecuteFunctions,
  operation: string,
  index: number,
): Promise<boolean> {
  if (operation === "check") return false;
  if (!this.getNode().credentials?.domainCanaryApi) {
    if (operation === "spfPreflight") return false;
    throw new UserError(KEY_REQUIRED);
  }
  const { apiKey } = await this.getCredentials("domainCanaryApi", index);
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new UserError(EMPTY_KEY);
  return true;
}

export class DomainCanary implements INodeType {
  description: INodeTypeDescription = {
    displayName: "DomainCanary",
    name: "domainCanary",
    icon: { light: "file:domaincanary.svg", dark: "file:domaincanary.svg" },
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: NODE_SUMMARY,
    documentationUrl: DOCS_URL,
    defaults: { name: "DomainCanary" },
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: "domainCanaryApi",
        required: false,
        displayOptions: { hide: { operation: ["check"] } },
      },
    ],
    properties: PROPERTIES,
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const output: INodeExecutionData[] = [];
    for (let i = 0; i < items.length; i++) {
      const pairedItem = { item: i };
      try {
        const operation = this.getNodeParameter("operation", i) as string;
        const useKey = await authenticate.call(this, operation, i);
        const options = {
          ...REQUEST_DEFAULTS,
          // Authentication may mutate headers. Keep them private to this item.
          headers: { ...REQUEST_DEFAULTS.headers },
          json: true,
          ...requestFor(operation, (name) => this.getNodeParameter(name, i, "")),
        };
        const response: IDataObject = useKey
          ? await this.helpers.httpRequestWithAuthentication.call(this, "domainCanaryApi", options)
          : await this.helpers.httpRequest(options);
        for (const json of outputRows(operation, response)) output.push({ json, pairedItem });
      } catch (error) {
        const data = error as {
          context?: { data?: IDataObject };
          response?: { data?: IDataObject };
        };
        const reason = data.context?.data?.error ?? data.response?.data?.error;
        const message = typeof reason === "string" && reason.trim()
          ? reason
          : (error as Error).message;
        if (!this.continueOnFail()) {
          throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i, message });
        }
        output.push({ json: { error: message }, pairedItem });
      }
    }
    return [output];
  }
}
