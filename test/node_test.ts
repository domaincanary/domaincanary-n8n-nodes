/**
 * The node class as n8n loads it. deno.json maps `n8n-workflow` to the stand-in beside this file,
 * so this runs with no npm install, from the package root (`deno task test`).
 */
import { assertEquals } from "./assert.ts";
import { DomainCanary } from "../nodes/DomainCanary/DomainCanary.node.ts";
import {
  DOCS_URL,
  NODE_SUMMARY,
  PROPERTIES,
  REQUEST_DEFAULTS,
} from "../nodes/DomainCanary/DomainCanaryDescription.ts";

Deno.test("the node class describes one main-in, main-out node with no credentials", () => {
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
  assertEquals(description.requestDefaults, REQUEST_DEFAULTS);
  assertEquals(description.properties, PROPERTIES);
  assertEquals("credentials" in description, false);
});

Deno.test("the icon the node names is the file beside it", async () => {
  const { icon } = new DomainCanary().description;
  assertEquals(icon, { light: "file:domaincanary.svg", dark: "file:domaincanary.svg" });
  const file = new URL("../nodes/DomainCanary/domaincanary.svg", import.meta.url);
  assertEquals((await Deno.stat(file)).isFile, true);
});
