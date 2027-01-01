/**
 * The node's panel, its request and the package around it, checked without n8n installed.
 *
 * Everything here reads files relative to this one, so the same tests run from the package root
 * (`deno task test`) and from any repository that holds this folder and imports this file.
 */
import { assert, assertEquals, assertMatch } from "./assert.ts";
import {
  API_ORIGIN,
  domainFrom,
  NODE_SUMMARY,
  PACKAGE_VERSION,
  PROPERTIES,
  type Property,
  REQUEST_DEFAULTS,
} from "../nodes/DomainCanary/DomainCanaryDescription.ts";

const ROOT = new URL("../", import.meta.url);
const NODE_DIR = new URL("nodes/DomainCanary/", ROOT);

const read = (path: string, base: URL = ROOT) => Deno.readTextFile(new URL(path, base));

/**
 * The package manifest. It is package.json in the published repository. A repository that keeps
 * this folder beside code of its own may hold it as package.template.json, so npm and Deno there
 * never read it as that repository's manifest.
 */
async function manifest(): Promise<Record<string, unknown>> {
  const names = new Set<string>();
  for await (const entry of Deno.readDir(ROOT)) names.add(entry.name);
  const name = ["package.json", "package.template.json"].find((n) => names.has(n));
  assert(name, "no package.json or package.template.json beside the node");
  return JSON.parse(await read(name));
}

Deno.test("domainFrom takes the domain out of what people paste", () => {
  const cases: [string, string][] = [
    ["example.com", "example.com"],
    ["  Example.COM  ", "example.com"],
    ["example.com.", "example.com"],
    ["support@example.com", "example.com"],
    ["Service Desk <support@mail.example.com>", "mail.example.com"],
    ["mailto:support@example.com", "example.com"],
    ["mailto:support@example.com?subject=Hi&cc=ops@other.example", "example.com"],
    ["https://www.example.com/pricing?plan=pro#faq", "www.example.com"],
    ["http://example.com:8080", "example.com"],
    ["https://user@team.example.org/", "team.example.org"],
    ["https://user:pass@example.com/a@b.example", "example.com"],
    ["example.com/path", "example.com"],
    ["example.com:8443/status", "example.com"],
    ["_dmarc.example.com", "_dmarc.example.com"],
    ["support@b\u00fccher.example", "xn--bcher-kva.example"],
    ["example.xn--p1ai", "example.xn--p1ai"],
  ];
  for (const [input, want] of cases) assertEquals(domainFrom(input), want, input);
});

Deno.test("an email address sends only its domain, whatever its local part holds", () => {
  // RFC 5322 lets a local part carry these, and a quoted one may hold @ and spaces. None of the
  // local part may reach the API, so the domain is what follows the last @.
  const locals = [
    "desk/billing",
    "desk?billing",
    "desk#billing",
    "desk+tag",
    "a!b$c%d&e'f*g=h^i`j{k|l}m~n",
    "first.last",
    '"desk@home"',
    '"desk billing"',
    '"support@one.example, ops"',
    '"a\\"b"',
  ];
  for (const local of locals) {
    assertEquals(domainFrom(`${local}@example.com`), "example.com", local);
    assertEquals(domainFrom(`Support <${local}@example.com>`), "example.com", `<${local}>`);
    // A mailto link must percent-encode a ? in the address (RFC 6068), because the first ?
    // starts its headers. Unencoded, what is left before it holds no domain and is refused.
    const mailto = local.includes("?") ? null : "example.com";
    assertEquals(domainFrom(`mailto:${local}@example.com`), mailto, `mailto:${local}`);
  }
});

Deno.test("domainFrom refuses a value with no whole domain in it, so nothing is sent", () => {
  const refused = [
    "",
    "@",
    " https:// ",
    "desk/billing",
    "desk/billing@",
    "desk/billing@example",
    "desk/billing@example.com/extra",
    "support@example.com (Service Desk)",
    "support@exa mple.com",
    "exa mple.com?x",
    "a%2f..%2fb",
    "localhost",
    "12345",
    "192.0.2.1",
    "https://192.0.2.1/",
    "https://[2001:db8::1]/",
    "example.com/x@y",
    "https://exa mple.com/",
    "example.123",
  ];
  for (const input of refused) assertEquals(domainFrom(input), null, input);
});

Deno.test("every request goes to DomainCanary and says which node sent it", () => {
  assertEquals(REQUEST_DEFAULTS.baseURL, API_ORIGIN);
  assertEquals(API_ORIGIN, "https://domaincanary.com");
  assertEquals(REQUEST_DEFAULTS.headers.Accept, "application/json");
  assertEquals(
    REQUEST_DEFAULTS.headers["User-Agent"],
    `n8n-nodes-domaincanary/${PACKAGE_VERSION}`,
  );
});

const field = (name: string): Property => {
  const found = PROPERTIES.find((p) => p.name === name);
  assert(found, `no ${name} field`);
  return found;
};

Deno.test("the panel keeps the original default and describes all six actions", () => {
  const resource = field("resource");
  const operation = field("operation");
  assertEquals(resource.options?.map((o) => o.value), ["domain"]);
  assertEquals(operation.default, "check");
  assertEquals(operation.options?.map((o) => o.value).sort(), [
    "addDomains",
    "bulkCheck",
    "check",
    "getRecords",
    "listDomains",
    "spfPreflight",
  ]);
  for (const option of operation.options ?? []) assert(option.action && option.description);
  for (const parameter of PROPERTIES.filter((p) => p.type === "string")) {
    assert(parameter.description?.trim(), parameter.name);
  }
  // n8n's linter wants both selectors kept out of expressions, and every default to be an option.
  for (const selector of [resource, operation]) {
    assertEquals(selector.noDataExpression, true, selector.name);
    assert(selector.options?.some((o) => o.value === selector.default), selector.name);
  }
  const domain = field("domain");
  assertEquals(domain.type, "string");
  assertEquals(domain.required, true);
  assertEquals(domain.default, "");
  assertEquals(domain.displayOptions?.show.operation, ["check", "spfPreflight", "getRecords"]);
});

/** Every string a user reads in the panel, with where it sits. */
function panelStrings(): { where: string; kind: "label" | "sentence" | "action"; text: string }[] {
  const out: { where: string; kind: "label" | "sentence" | "action"; text: string }[] = [
    { where: "node description", kind: "sentence", text: NODE_SUMMARY },
  ];
  for (const p of PROPERTIES) {
    out.push({ where: p.name, kind: "label", text: p.displayName });
    if (p.description) out.push({ where: p.name, kind: "sentence", text: p.description });
    for (const o of p.options ?? []) {
      out.push({ where: `${p.name}.${o.value}`, kind: "label", text: o.name });
      if (o.action) out.push({ where: `${p.name}.${o.value}`, kind: "action", text: o.action });
      if (o.description) {
        out.push({ where: `${p.name}.${o.value}`, kind: "sentence", text: o.description });
      }
    }
  }
  return out;
}

Deno.test("panel copy follows n8n's casing and full-stop rules", () => {
  const small = new Set(["a", "an", "and", "as", "at", "for", "in", "of", "on", "or", "the", "to"]);
  for (const { where, kind, text } of panelStrings()) {
    assertEquals(text, text.trim(), where);
    assert(!/[\u2013\u2014]/.test(text), `dash in ${where}`);
    if (kind === "label") {
      // Title Case: every word but the small ones starts with a capital.
      for (const word of text.split(" ")) {
        if (!small.has(word)) assertMatch(word, /^[A-Z0-9]/, `${where}: ${text}`);
      }
    } else {
      // Sentence case: each sentence starts with a capital, and no other word has one unless it
      // is a name or an acronym.
      const sentences = text.split(/(?<=\.) /);
      for (const sentence of sentences) {
        assertMatch(sentence, /^[A-Z]/, `${where}: ${text}`);
        for (const word of sentence.split(" ").slice(1)) {
          assert(
            !/^[A-Z][a-z]+$/.test(word) || ["DomainCanary", "Business"].includes(word),
            `${where}: "${word}" in ${text}`,
          );
        }
      }
      // n8n's linter: one sentence ends bare, two or more end with a full stop.
      if (kind === "action" || sentences.length === 1) {
        assert(!text.endsWith("."), `${where} ends with a full stop: ${text}`);
      } else {
        assert(text.endsWith("."), `${where} lacks its full stop: ${text}`);
      }
    }
  }
});

Deno.test("the manifest meets n8n's community node rules", async () => {
  const pkg = await manifest();
  assertMatch(String(pkg.name), /^(@[a-z0-9-]+\/)?n8n-nodes-[a-z0-9-]+$/);
  assertEquals(pkg.name, "@domaincanary/n8n-nodes-domaincanary");
  assertEquals(pkg.version, PACKAGE_VERSION);
  assert((pkg.keywords as string[]).includes("n8n-community-node-package"));
  assertEquals(pkg.license, "MIT");
  assertEquals(pkg.files, ["dist", "README.md", "LICENSE"]);
  assertMatch(String(pkg.homepage), /^https:\/\//);
  const author = pkg.author as Record<string, string>;
  assert(author.name?.trim() && author.email?.includes("@"), "author needs a name and an email");
  const repository = pkg.repository as Record<string, string>;
  assertEquals(repository.url, "git+https://github.com/domaincanary/domaincanary-n8n-nodes.git");
  // Verified nodes may not have runtime dependencies, and n8n itself provides n8n-workflow.
  assertEquals(pkg.dependencies, undefined);
  assertEquals(pkg.peerDependencies, { "n8n-workflow": "*" });
  assertEquals(pkg.overrides, undefined);
  // No install or lifecycle scripts at all: the package ships built files and nothing runs.
  assertEquals(pkg.scripts, undefined);
  const n8n = pkg.n8n as { n8nNodesApiVersion: number; nodes: string[]; credentials?: string[] };
  assertEquals(n8n.n8nNodesApiVersion, 1);
  assertEquals(n8n.credentials, ["dist/credentials/DomainCanaryApi.credentials.js"]);
  assertEquals(n8n.nodes, ["dist/nodes/DomainCanary/DomainCanary.node.js"]);
});

Deno.test("each node and credential has source and a build target", async () => {
  const n8n = (await manifest()).n8n as { nodes: string[]; credentials: string[] };
  const build = await read("deno.json");
  for (const built of [...n8n.nodes, ...n8n.credentials]) {
    assert(build.includes(built));
    const source = built.replace(/^dist\//, "").replace(/\.js$/, ".ts");
    const info = await Deno.stat(new URL(source, ROOT));
    assert(info.isFile, source);
  }
});

Deno.test("the build keeps n8n-workflow external and copies the codex and icon", async () => {
  const deno = await read("deno.json");
  assert(deno.includes("--external n8n-workflow"), "the bundle must not inline n8n-workflow");
  assert(deno.includes("--format cjs"), "n8n loads nodes with require()");
  assert(deno.includes("nodes/DomainCanary/DomainCanary.node.json"));
  assert(deno.includes("nodes/DomainCanary/domaincanary.svg"));
});

Deno.test("the codex file names the package and uses n8n's categories", async () => {
  const codex = JSON.parse(await read("DomainCanary.node.json", NODE_DIR));
  const pkg = await manifest();
  const source = await read("DomainCanary.node.ts", NODE_DIR);
  // n8n wants the package name and the node's own name, joined by a dot.
  const nodeName = source.match(/^\s+name: "(\w+)",$/m)?.[1];
  assertEquals(codex.node, `${pkg.name}.${nodeName}`);
  assertEquals(codex.codexVersion, "1.0");
  const version = source.match(/^\s+version: (\d+),$/m)?.[1];
  assertEquals(codex.nodeVersion, `${version}.0`);
  const allowed = [
    "Data & Storage",
    "Finance & Accounting",
    "Marketing & Content",
    "Productivity",
    "Miscellaneous",
    "Sales",
    "Development",
    "Analytics",
    "Communication",
    "Utility",
  ];
  assert(codex.categories.length > 0);
  for (const category of codex.categories) assert(allowed.includes(category), category);
  for (const link of codex.resources.primaryDocumentation) {
    assertMatch(link.url, /^https:\/\/domaincanary\.com\//);
  }
});

Deno.test("the icon is an SVG beside the node, and the node points at it for both themes", async () => {
  const svg = await read("domaincanary.svg", NODE_DIR);
  assert(svg.startsWith("<svg "), "the icon file must be SVG");
  assert(svg.includes('viewBox="0 0 120 120"'));
  const source = await read("DomainCanary.node.ts", NODE_DIR);
  assert(
    source.includes('icon: { light: "file:domaincanary.svg", dark: "file:domaincanary.svg" }'),
  );
});

Deno.test("the node class sets what n8n's linter requires of a description", async () => {
  const source = await read("DomainCanary.node.ts", NODE_DIR);
  for (
    const line of [
      'name: "domainCanary",',
      "subtitle: ",
      "usableAsTool: true,",
      "inputs: [NodeConnectionTypes.Main],",
      "outputs: [NodeConnectionTypes.Main],",
      "properties: PROPERTIES,",
      'name: "domainCanaryApi",',
    ]
  ) {
    assert(source.includes(line), line);
  }
});

Deno.test("the node reads no environment, files or timers", async () => {
  // n8n refuses these in verified nodes, and n8n Cloud blocks them.
  const banned =
    /\b(process|globalThis|__dirname|__filename|setTimeout|setInterval|require|Deno)\b/;
  for (
    const name of [
      "DomainCanary.node.ts",
      "DomainCanaryDescription.ts",
      "../../credentials/DomainCanaryApi.credentials.ts",
    ]
  ) {
    const code = (await read(name, NODE_DIR)).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert(!banned.test(code), `${name}: ${code.match(banned)?.[0]}`);
    assert(!/\bfrom "(?!n8n-workflow"|\.\/)/.test(code), `${name} imports a package`);
  }
});

Deno.test("the publish workflow publishes from GitHub Actions with provenance", async () => {
  const publish = await read(".github/workflows/publish.yml");
  assert(publish.includes("id-token: write"), "provenance needs an OIDC token");
  assert(publish.includes("npm publish --provenance --access public"));
  assert(publish.includes("tags:"), "publishing starts from a version tag");
  assert(
    publish.includes('"@domaincanary/n8n-nodes-domaincanary@${GITHUB_REF_NAME}"'),
    "scan the tagged version",
  );
  // The scanner exits 0 for a pass and 2 for a rejection. Older ones exited 0 for both.
  const scanner = publish.match(/scan-community-package@(\d+)\.\S+ "\$spec" .*\|\| code=\$\?/);
  assert(Number(scanner?.[1]) >= 1, "the scan step needs a scanner with a truthful exit status");
  assertMatch(publish, /if \[ "\$code" -eq 0 \]; then\n\s+exit 0\n/);
  assertMatch(publish, /if \[ "\$code" -eq 2 \][^\n]*; then\n\s+echo [^\n]*\n\s+exit 1\n/);
  // The token is granted to the publish job alone, never to a job that installs packages.
  assertEquals(publish.match(/id-token: write/g)?.length, 1);
  const ci = await read(".github/workflows/ci.yml");
  assert(!ci.includes("id-token"), "CI installs n8n's linter and must not hold a publish token");
  // jq exits non-zero on false only with -e.
  assertMatch(ci, /jq -e '[^']*\.warnings == \[\]'/, "a scanner warning must stop a release");
  assert(ci.includes("--ignore-scripts"), "CI installs packages without running their scripts");
});

Deno.test("the README, license and copy follow the listing rules", async () => {
  const license = await read("LICENSE");
  assert(
    (await read("README.md")).includes(
      "(https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/LICENSE)",
    ),
  );
  assert(license.startsWith("MIT License"));
  const readme = await read("README.md");
  for (const heading of ["## Install", "## Check domain", "## What you get back", "## Limits"]) {
    assert(readme.includes(`\n${heading}\n`), heading);
  }
});

/** Every file in the package, skipping build output and installed packages. */
export async function packageFiles(dir = ROOT, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const entry of Deno.readDir(dir)) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory) {
      if (["dist", "node_modules", ".git"].includes(entry.name)) continue;
      out.push(...await packageFiles(new URL(`${entry.name}/`, dir), `${path}/`));
    } else if (entry.isFile) {
      out.push(path);
    }
  }
  return out.sort();
}

Deno.test("no file in the package uses a dash", async () => {
  const files = await packageFiles();
  assert(files.includes("README.md") && files.includes("nodes/DomainCanary/DomainCanary.node.ts"));
  for (const file of files) {
    assert(!/[\u2013\u2014]/.test(await read(file)), `dash in ${file}`);
  }
});

Deno.test("examples import with linked steps, valid action parameters and user-supplied credentials", async () => {
  const type = (await manifest()).name + ".domainCanary";
  const readme = await read("README.md");
  const files = (await packageFiles()).filter((name) =>
    name.startsWith("examples/") && name.endsWith(".json")
  );
  assertEquals(files.length, 3);
  const operations = new Set<string>();
  for (const file of files) {
    assert(
      readme.includes(
        "(https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/" + file + ")",
      ),
      file,
    );
    const flow = JSON.parse(await read(file));
    assertEquals(flow.active, false);
    const names = new Set<string>();
    for (const node of flow.nodes) {
      assert(!names.has(node.name) && node.id && node.typeVersion && !node.credentials, node.name);
      names.add(node.name);
      if (node.type.startsWith("n8n-nodes-base.")) continue;
      assertEquals(node.type, type);
      assertEquals(node.typeVersion, 1);
      const { resource, operation } = node.parameters;
      assertEquals(resource, "domain");
      assert(field("operation").options?.some((o) => o.value === operation), operation);
      operations.add(operation);
      const shown = PROPERTIES.filter((p) =>
        !p.displayOptions?.show.operation || p.displayOptions.show.operation.includes(operation)
      );
      for (const key of Object.keys(node.parameters)) {
        assert(shown.some((p) => p.name === key), key);
      }
      for (const p of shown) if (p.required) assert(node.parameters[p.name], p.name);
    }
    for (const from of Object.keys(flow.connections)) {
      assert(names.has(from), from);
      for (const edge of flow.connections[from].main.flat()) {
        assert(names.has(edge.node), edge.node);
      }
    }
  }
  assertEquals([...operations].sort(), [
    "addDomains",
    "bulkCheck",
    "getRecords",
    "listDomains",
    "spfPreflight",
  ]);
});
