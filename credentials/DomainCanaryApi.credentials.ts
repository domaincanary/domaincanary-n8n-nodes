import type {
  IAuthenticateGeneric,
  Icon,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from "n8n-workflow";

export class DomainCanaryApi implements ICredentialType {
  icon: Icon = {
    light: "file:../nodes/DomainCanary/domaincanary.svg",
    dark: "file:../nodes/DomainCanary/domaincanary.svg",
  };
  name = "domainCanaryApi";
  displayName = "DomainCanary API";
  documentationUrl = "https://domaincanary.com/docs#api-key";
  properties: INodeProperties[] = [
    {
      displayName: "API Key",
      name: "apiKey",
      type: "string",
      typeOptions: { password: true },
      default: "",
      required: true,
      description:
        "Create an API key in your DomainCanary account settings. Keys on both free and paid plans pass the connection test.",
    },
  ];
  authenticate: IAuthenticateGeneric = {
    type: "generic",
    properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey.trim()}}" } },
  };
  test: ICredentialTestRequest = {
    request: { baseURL: "https://domaincanary.com", url: "/api/v1/account", method: "GET" },
  };
}
