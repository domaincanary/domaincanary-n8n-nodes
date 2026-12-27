import { type INodeType, type INodeTypeDescription, NodeConnectionTypes } from "n8n-workflow";
import { DOCS_URL, NODE_SUMMARY, PROPERTIES, REQUEST_DEFAULTS } from "./DomainCanaryDescription.ts";

/**
 * The DomainCanary node: one action, Check domain, which runs the free email health check on a
 * domain and returns the report as one item. It needs no credentials.
 */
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
    requestDefaults: REQUEST_DEFAULTS,
    properties: PROPERTIES,
  };
}
