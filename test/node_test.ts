import {
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  NodeOperationError,
} from "n8n-workflow";
import { DomainCanaryApi } from "../credentials/DomainCanaryApi.credentials.ts";
/**
 * The node class as n8n loads it. deno.json maps `n8n-workflow` to the stand-in beside this file,
 * so this runs with no npm install, from the package root (`deno task test`).
 */
import { assert, assertEquals, assertRejects } from "./assert.ts";
import { DomainCanary } from "../nodes/DomainCanary/DomainCanary.node.ts";
import {
  DOCS_URL,
  EMPTY_DOMAIN,
  EMPTY_KEY,
  KEY_REQUIRED,
  NODE_SUMMARY,
  NOT_A_DOMAIN,
  PROPERTIES,
} from "../nodes/DomainCanary/DomainCanaryDescription.ts";

Deno.test("the node class describes one main-in, main-out node with an optional key", () => {
  const { description } = new DomainCanary();
  assertEquals(description.name, "domainCanary");
  assertEquals(description.displayName, "DomainCanary");
  assertEquals(description.defaults, { name: "DomainCanary" });
  assertEquals(description.version, 1);
  assertEquals(description.inputs, ["main"]);
  assertEquals(description.outputs, ["main"]);
  assertEquals(description.usableAsTool, true);
  assertEquals(description.description, NODE_SUMMARY);
  assertEquals(description.documentationUrl, DOCS_URL);

  assertEquals(description.properties, PROPERTIES);
  assertEquals(description.credentials, [{
    name: "domainCanaryApi",
    required: false,
    displayOptions: { hide: { operation: ["check"] } },
  }]);
});

Deno.test("the icon the node names is the file beside it", async () => {
  const { icon } = new DomainCanary().description;
  assertEquals(icon, { light: "file:domaincanary.svg", dark: "file:domaincanary.svg" });
  const file = new URL("../nodes/DomainCanary/domaincanary.svg", import.meta.url);
  assertEquals((await Deno.stat(file)).isFile, true);
});

const credential = new DomainCanaryApi();

Deno.test("the masked API key authenticates a GET to the account endpoint", () => {
  assertEquals(credential.name, "domainCanaryApi");
  assertEquals(credential.properties[0].name, "apiKey");
  assertEquals(credential.properties[0].typeOptions?.password, true);
  assertEquals(
    credential.authenticate.properties.headers.Authorization,
    "=Bearer {{$credentials.apiKey.trim()}}",
  );
  const { method, baseURL, url } = credential.test.request;
  assertEquals(method, "GET");
  assertEquals(new URL(url, baseURL).href, "https://domaincanary.com/api/v1/account");
});

function harness(
  inputs: IDataObject[],
  response: IDataObject | Error = {},
  credentials?: IDataObject,
  keepGoing = false,
) {
  const reply = () =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
  const sent: IHttpRequestOptions[] = [];
  const reads: number[] = [];
  const context: IExecuteFunctions = {
    getInputData: () => inputs.map((json) => ({ json })),
    getNodeParameter: (name, i, fallback) =>
      Object.hasOwn(inputs[i], name) ? inputs[i][name] : fallback,
    getNode: () =>
      credentials ? { credentials: { domainCanaryApi: { id: "id", name: "key" } } } : {},
    getCredentials: (name, index) => {
      assertEquals(name, credential.name);
      reads.push(index);
      return Promise.resolve(credentials ?? {});
    },
    continueOnFail: () => keepGoing,
    helpers: {
      httpRequest(options) {
        sent.push(options);
        return reply();
      },
      httpRequestWithAuthentication(name, options) {
        assertEquals(name, credential.name);
        assert(options.headers);
        options.headers.Authorization = "Bearer " + String(credentials?.apiKey).trim();
        sent.push(options);
        return reply();
      },
    },
  };
  return { sent, reads, run: () => new DomainCanary().execute.call(context) };
}

const key = { apiKey: "sample" };

Deno.test("paid actions show the API reason for n8n and HTTP errors in both failure modes", async () => {
  const inputs = [{ operation: "listDomains" }];
  for (const source of ["context", "response"]) {
    const reason = "This action requires a paid plan.";
    const failure = Object.assign(new Error("Forbidden"), {
      [source]: { data: { error: reason } },
    });
    await assertRejects(harness(inputs, failure, key).run, NodeOperationError, reason);
    assertEquals(await harness(inputs, failure, key, true).run(), [[
      { json: { error: reason }, pairedItem: { item: 0 } },
    ]]);
  }
});

Deno.test("empty and non-text API errors preserve the original message", async () => {
  for (const error of ["   ", 403, null]) {
    const failure = Object.assign(new Error("Forbidden"), { response: { data: { error } } });
    const inputs = [{ operation: "listDomains" }];
    await assertRejects(harness(inputs, failure, key).run, NodeOperationError, failure.message);
    const [[item]] = await harness(inputs, failure, key, true).run();
    assertEquals(item.json.error, failure.message);
  }
});

const spf = { operation: "spfPreflight", domain: "support@Example.com", record: "v=spf1 -all" };

Deno.test("SPF sends the proposed record with an optional key and Check domain always stays public", async () => {
  for (const credentials of [key, undefined]) {
    const session = harness([spf, { operation: "check", domain: "Support <help@example.com>" }], {
      domain: "example.com",
    }, credentials);
    const [items] = await session.run();
    assertEquals(items.length, 2);
    assertEquals(session.reads, credentials ? [0] : []);
    const [change, check] = session.sent;
    assertEquals(change.method, "POST");
    assertEquals(change.url, "/api/v1/spf-preflight");
    assertEquals(change.body, { domain: "example.com", record: spf.record });
    assertEquals(change.headers?.Authorization, credentials ? "Bearer sample" : undefined);
    assertEquals(check.url, "/c/example.com");
    assertEquals(check.method, "GET");
    assertEquals(check.qs, { format: "json" });
    assertEquals(check.headers?.Authorization, undefined);
  }
});

Deno.test("absent or empty credentials stop protected requests before the network", async () => {
  for (
    const operation of ["bulkCheck", "addDomains", "listDomains", "getRecords", "spfPreflight"]
  ) {
    for (const credentials of [undefined, {}, { apiKey: "  " }]) {
      if (operation === "spfPreflight" && !credentials) continue;
      const session = harness([{ ...spf, operation, domains: "example.com" }], {}, credentials);
      await assertRejects(session.run, NodeOperationError, credentials ? EMPTY_KEY : KEY_REQUIRED);
      assertEquals(session.sent, []);
    }
  }
});

Deno.test("invalid domains and blank records stop locally, with per-item errors on request", async () => {
  for (const operation of ["check", "spfPreflight", "getRecords"]) {
    for (const domain of ["", null, 123, "desk/billing@example", "a%2f..%2fb", "exa mple.com?x"]) {
      const session = harness([{ ...spf, operation, domain }], {}, key);
      await assertRejects(
        session.run,
        NodeOperationError,
        typeof domain === "string" && domain ? NOT_A_DOMAIN : EMPTY_DOMAIN,
      );
      assertEquals(session.sent, []);
    }
  }
  const session = harness([{ ...spf, record: " " }, spf], { verdict: "pass" }, undefined, true);
  const [[bad, good]] = await session.run();
  assert(bad.json.error);
  assertEquals(good, { json: { verdict: "pass" }, pairedItem: { item: 1 } });
  assertEquals(session.sent.length, 1);
});

Deno.test("bulk accepts text and arrays, splits rows and keeps timestamps and item links", async () => {
  const domains = ["a.example", "b.example", "c.example"];
  const rows = domains.map((domain) => ({ domain, verdict: "protected" }));
  const checked_at = "2026-01-01T00:00:00Z";
  const session = harness(
    ["A.example, b.example\nc.example", domains].map((domains) => ({
      operation: "bulkCheck",
      domains,
    })),
    { rows, checked_at },
    key,
  );
  const [output] = await session.run();
  assertEquals(
    output,
    [0, 1].flatMap((item) =>
      rows.map((row) => ({ json: { ...row, checked_at }, pairedItem: { item } }))
    ),
  );
  for (const request of session.sent) {
    assertEquals(request.method, "POST");
    assertEquals(request.url, "/api/v1/check");
    assertEquals(request.headers?.Authorization, "Bearer sample");
    assertEquals(request.body, { domains });
  }
});

Deno.test("list emits each domain and records keep the parent domain", async () => {
  const domains = [{ name: "one.example" }, { name: "two.example" }];
  const list = harness([{ operation: "listDomains" }], { domains }, key);
  assertEquals(await list.run(), [domains.map((json) => ({ json, pairedItem: { item: 0 } }))]);
  assertEquals(list.sent[0].url, "/api/v1/domains");
  assertEquals(list.sent[0].method, "GET");
  const records = { domain: "one.example", records: [{ host: "_dmarc", value: null }] };
  const get = harness([{ operation: "getRecords", domain: "https://One.example/" }], records, key);
  assertEquals(await get.run(), [[{ json: records, pairedItem: { item: 0 } }]]);
  assertEquals(get.sent[0].url, "/api/v1/domains/one.example/records");
  assertEquals(get.sent[0].method, "GET");
});

Deno.test("add trims a group, omits blank groups and preserves skipped names", async () => {
  const operation = "addDomains";
  const response = {
    added: ["one.example"],
    skipped: [{ name: "two.example", reason: "already-added" }],
  };
  const session = harness(
    [{ operation, domains: "one.example", group: " " }, {
      operation,
      domains: "one.example,\ntwo.example",
      group: " Demo ",
    }],
    response,
    key,
  );
  const [output] = await session.run();
  assertEquals(output[1].json, response);
  assertEquals(session.sent[0].method, "POST");
  assertEquals(session.sent[0].url, "/api/v1/domains");
  assertEquals(session.sent[0].body, { domains: ["one.example"] });
  assertEquals(session.sent[1].body, { domains: ["one.example", "two.example"], group: "Demo" });
});

Deno.test("both lists accept the limit and reject invalid batches intact", async () => {
  for (const [operation, limit] of [["bulkCheck", 200], ["addDomains", 100]] as const) {
    const names = Array.from({ length: limit }, (_, i) => `d${i}.example`);
    const full = harness([{ operation, domains: names.join(" ") }], { rows: [] }, key);
    await full.run();
    assertEquals(full.sent[0].body, { domains: names });
    for (const domains of [" , ", [], [...names, "extra.example"], ["ok.example", 42]]) {
      const session = harness([{ operation, domains }], {}, key);
      await assertRejects(session.run, NodeOperationError, "");
      assertEquals(session.sent, []);
    }
  }
});
