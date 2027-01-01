/**
 * A stand-in for the n8n-workflow package, so Deno can type-check and load the node class with no
 * npm install. deno.json maps the bare `n8n-workflow` import here.
 *
 * It holds the values the node uses at run time and the slice of n8n's types the node fills
 * in, written to match n8n-workflow 3.x field for field. The published package resolves the real
 * n8n-workflow instead: n8n provides it as a peer dependency, the build keeps it external, and CI
 * type-checks the node against it with tsc.
 */

export const NodeConnectionTypes = { Main: "main" } as const;
export type NodeConnectionType = (typeof NodeConnectionTypes)[keyof typeof NodeConnectionTypes];

export type NodePropertyTypes =
  | "boolean"
  | "collection"
  | "color"
  | "dateTime"
  | "fixedCollection"
  | "hidden"
  | "json"
  | "notice"
  | "multiOptions"
  | "number"
  | "options"
  | "string";

export type NodeParameterValue = string | number | boolean | undefined | null;
export type GenericValue = string | object | number | boolean | undefined | null;

export interface IDataObject {
  [key: string]: GenericValue | IDataObject | GenericValue[] | IDataObject[];
}

export type IHttpRequestMethods = "DELETE" | "GET" | "HEAD" | "PATCH" | "POST" | "PUT";

export interface IHttpRequestOptions {
  url: string;
  baseURL?: string;
  headers?: IDataObject;
  method?: IHttpRequestMethods;
  qs?: IDataObject;
  body?: IDataObject;
  json?: boolean;
  timeout?: number;
  returnFullResponse?: boolean;
}

export interface IDisplayOptions {
  hide?: { [key: string]: NodeParameterValue[] | undefined };
  show?: {
    "@version"?: number[];
    "@tool"?: boolean[];
    [key: string]: NodeParameterValue[] | undefined;
  };
}

export interface INodePropertyOptions {
  name: string;
  value: string | number | boolean;
  action?: string;
  description?: string;
  displayOptions?: IDisplayOptions;
}

export interface INodeProperties {
  displayName: string;
  name: string;
  type: NodePropertyTypes;
  default: NodeParameterValue | IDataObject | NodeParameterValue[];
  description?: string;
  typeOptions?: { password?: boolean; rows?: number };
  displayOptions?: IDisplayOptions;
  options?: Array<INodePropertyOptions | INodeProperties>;
  placeholder?: string;
  noDataExpression?: boolean;
  required?: boolean;
}

export type Themed<T> = T | { light: T; dark: T };
export type IconFile = `file:${string}.png` | `file:${string}.svg`;
export type Icon = `fa:${string}` | Themed<IconFile>;

type NodeGroupType = "input" | "output" | "organization" | "schedule" | "transform" | "trigger";

export interface INodeTypeDescription {
  displayName: string;
  name: string;
  icon?: Icon;
  group: NodeGroupType[];
  description: string;
  documentationUrl?: string;
  subtitle?: string;
  usableAsTool?: true;
  version: number | number[];
  defaults: Partial<{ color: string; name: string }>;
  inputs: NodeConnectionType[];
  outputs: NodeConnectionType[];
  properties: INodeProperties[];
  credentials?: { name: string; required?: boolean; displayOptions?: IDisplayOptions }[];
}

export interface INodeType {
  description: INodeTypeDescription;
}

export interface IAuthenticateGeneric {
  type: "generic";
  properties: { headers: Record<string, string> };
}
export interface ICredentialTestRequest {
  request: IHttpRequestOptions;
}
export interface ICredentialType {
  icon?: Icon;
  name: string;
  displayName: string;
  properties: INodeProperties[];
  authenticate?: IAuthenticateGeneric;
  test?: ICredentialTestRequest;
}
export interface INodeExecutionData {
  json: IDataObject;
  pairedItem?: { item: number };
}
export interface INode {
  credentials?: Record<string, { id: string; name: string }>;
}
export interface IExecuteFunctions {
  getInputData(): INodeExecutionData[];
  getNodeParameter(name: string, index: number, fallback?: unknown): unknown;
  getNode(): INode;
  getCredentials(name: string, index: number): Promise<IDataObject>;
  continueOnFail(): boolean;
  helpers: {
    httpRequest(options: IHttpRequestOptions): Promise<IDataObject>;
    httpRequestWithAuthentication(name: string, options: IHttpRequestOptions): Promise<IDataObject>;
  };
}
export class NodeOperationError extends Error {
  constructor(_node: INode, error: Error, public context: { itemIndex: number; message?: string }) {
    super(context.message ?? error.message);
  }
}

export class UserError extends Error {}
