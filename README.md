# @domaincanary/n8n-nodes-domaincanary

Check a domain's email authentication from an n8n workflow. The
[DomainCanary](https://domaincanary.com) node reads the domain's DMARC, SPF and DKIM records and
finds out where its DMARC reports go. It also checks the MX records, a blocklist, MTA-STS, TLS-RPT
and BIMI.

You get every problem back, worst first. When one record fixes a problem, you also get that record
to publish.

The node runs the same check as the free
[email health check](https://domaincanary.com/tools/checkup) on
[domaincanary.com](https://domaincanary.com). It needs no account and no API key, so there's no
credential to set up.

## Install

If you host n8n yourself, open **Settings**, then **Community nodes**, and install
`@domaincanary/n8n-nodes-domaincanary`. Then search the nodes panel for DomainCanary. n8n Cloud
offers only the community nodes that n8n has verified.

On your own server, you can also install the package from the command line:

```sh
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install @domaincanary/n8n-nodes-domaincanary
```

Restart n8n after a command-line install. The n8n docs cover
[installing community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management).

## Check domain

The node's action is **Check domain**. Type a domain into the **Domain** field, or take one from an
earlier node with an expression such as `{{ $json.domain }}`.

If you paste an email address or a web address, the node checks the domain in it. For
`support@example.com`, `https://example.com/pricing` or `Service Desk <support@example.com>`, it
checks example.com. It checks a subdomain such as www.example.com as its own domain, so leave off
the `www.` to check the main one. The node sends only the domain, never the rest of the address.

The node also works as a tool for an AI Agent node, so an agent can check a domain when a
conversation needs it.

## What you get back

Each check returns an item with these fields:

| Field                | What it holds                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain`             | The domain checked, in lowercase.                                                                                                                                    |
| `url`                | The same report as a web page you can open or send to someone.                                                                                                       |
| `complete`           | `false` when a DNS lookup didn't finish. An empty `issues` list means nothing then, so check again.                                                                  |
| `issues`             | Every error and warning, worst first. Each has `check`, `level` (`error` or `warn`) and `message`, and a `fix` with the record to publish when one record fixes it.  |
| `checks`             | One entry per check (`dmarc`, `spf`, `dkim`, `reports`, `mx`, `blocklists`, `mta-sts`, `tls-rpt`, `bimi`), each with a `status`, a `summary` and the record it read. |
| `blocklists_checked` | The blocklists the check uses. When there was no address to look up, `blocklists` has the status `unknown`.                                                          |

`status` is `ok`, `warn`, `error` or `unknown`. A domain that takes no mail (a null MX record) has
no `mta-sts` or `tls-rpt` entry.

This is part of the item for example.com:

```json
{
  "domain": "example.com",
  "url": "https://domaincanary.com/tools/checkup/example.com",
  "complete": true,
  "issues": [
    {
      "check": "dkim",
      "level": "error",
      "message": "p= is empty, which revokes the key. Signatures using this selector will fail."
    },
    {
      "check": "dmarc",
      "level": "warn",
      "message": "No rua= tag, so receivers send no reports."
    }
  ],
  "checks": {
    "dmarc": {
      "status": "warn",
      "summary": "p=reject",
      "detail": "v=DMARC1;p=reject;sp=reject;adkim=s;aspf=s"
    },
    "spf": { "status": "ok", "summary": "0/10 lookups", "detail": "v=spf1 -all" },
    "dkim": { "status": "error", "summary": "selector google", "detail": "v=DKIM1; p=" }
  },
  "blocklists_checked": ["SpamCop"]
}
```

The wording of messages and summaries changes as the check improves. Build your workflow on `level`,
`check` and `status`, and pass `message` on to people.

## An example workflow

Check your customers' domains every Monday and post the ones with errors to Slack:

1. A **Schedule Trigger** node that runs weekly.
2. A node that reads your list of domains, such as **Google Sheets** or **Postgres**.
3. A **Loop Over Items** node with a batch size of 5. Inside the loop, **DomainCanary** with
   **Domain** set to `{{ $json.domain }}`, then a **Wait** node of 11 minutes (see Limits below).
4. A **Filter** node that keeps items where
   `{{ $json.issues.filter(i => i.level === 'error').length }}` is greater than 0.
5. **Slack**, posting `{{ $json.domain }}`, `{{ $json.issues[0].message }}` and `{{ $json.url }}`.

For a support queue, put the node after your help desk's trigger and set **Domain** to the
customer's email address. The node checks their domain, and the next node can add the issues to the
ticket.

## Limits

The API is free. Each IP address gets an allowance of lookups, shared with the free tools on
domaincanary.com. On an address nothing else uses, the allowance covers five checks in a row.

The allowance refills once 10 minutes pass with no check from your address. Every check starts those
10 minutes again, so spacing single checks a minute or two apart doesn't help. When the allowance
runs out, the node stops with a 429 (too many requests) error. Wait 11 minutes without a check, then
try again.

To check a long list, put the node in a **Loop Over Items** node with a batch size of 5, and add a
**Wait** node of 11 minutes after it inside the loop. A list of 50 domains then takes about two
hours. On n8n Cloud, other workflows can share your IP address and its allowance, so a batch can
still stop there.

The node sends the domain to domaincanary.com and nothing else from your workflow. When the
**Domain** field holds no domain, the node stops and sends nothing.

## Development

You build and test this package with [Deno](https://deno.com). None of these commands need npm:

```sh
deno task test    # the tests
deno task check   # type-check the node
deno task build   # write dist/, the files npm publishes
```

The tests and the type check use a small stand-in for `n8n-workflow` in `test/`. CI also installs
n8n's own tools (`.github/workflows/ci.yml`). It runs `n8n-node lint`, then type-checks the node
against the real `n8n-workflow` with `tsc`.

## Release

1. Change `version` in `package.json` and `PACKAGE_VERSION` in
   `nodes/DomainCanary/DomainCanaryDescription.ts` to the new version. The tests fail until the two
   match.
2. Add the version to the history below, then commit and push to `master`. Wait for CI to pass.
3. Tag the commit with the bare version and push the tag:

   ```sh
   git tag 0.1.2
   git push origin 0.1.2
   ```

Pushing the tag starts `.github/workflows/publish.yml`. That workflow runs CI again and publishes to
npm with a provenance statement. Then it runs n8n's package scanner on the published package. The
comment at the top of publish.yml covers the npm setup, including the very first publish.

## Version history

- 0.1.2: the codex file names the node the way n8n expects. The node itself works the same.
- 0.1.1: the first release, with the Check domain action.

## Licence

MIT. See [LICENSE](LICENSE).
