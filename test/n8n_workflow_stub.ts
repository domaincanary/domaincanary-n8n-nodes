/**
 * A stand-in for the n8n-workflow package, so Deno can type-check and load the node class with no
 * npm install. deno.json maps the bare `n8n-workflow` import here.
 *
 * It holds the one value the node uses at run time and the slice of n8n's types the node fills
 * in, written to match n8n-workflow 2.x field for field. The published package resolves the real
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
  json?: boolean;
  timeout?: number;
  returnFullResponse?: boolean;
}

/** n8n's declarative request options: the same as above, with the URL left optional. */
export type DeclarativeRequestOptions = Omit<IHttpRequestOptions, "url"> & { url?: string };

export interface IExecuteSingleFunctions {
  getItemIndex(): number;
  getNodeParameter(
    parameterName: string,
    fallbackValue?: unknown,
    options?: object,
  ): NodeParameterValue | object;
}

export type PreSendAction = (
  this: IExecuteSingleFunctions,
  requestOptions: IHttpRequestOptions,
) => Promise<IHttpRequestOptions>;

export interface INodeRequestSend {
  preSend?: PreSendAction[];
  paginate?: boolean | string;
  property?: string;
  type?: "body" | "query";
  value?: string;
}

export interface INodePropertyRouting {
  request?: DeclarativeRequestOptions;
  send?: INodeRequestSend;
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
  routing?: INodePropertyRouting;
  displayOptions?: IDisplayOptions;
}

export interface INodeProperties {
  displayName: string;
  name: string;
  type: NodePropertyTypes;
  default: NodeParameterValue | IDataObject | NodeParameterValue[];
  description?: string;
  hint?: string;
  displayOptions?: IDisplayOptions;
  options?: Array<INodePropertyOptions | INodeProperties>;
  placeholder?: string;
  noDataExpression?: boolean;
  required?: boolean;
  routing?: INodePropertyRouting;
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
  requestDefaults?: DeclarativeRequestOptions;
}

export interface INodeType {
  description: INodeTypeDescription;
}
