# @domaincanary/n8n-nodes-domaincanary

Check email authentication, test SPF changes before publishing, and manage monitored domains in n8n.
**Check domain** and **Check an SPF change** work free without an account.

## Install

On self-hosted n8n, owners and admins can open **Instance settings**, then **Community nodes**, and
install `@domaincanary/n8n-nodes-domaincanary`. Search the nodes panel for **DomainCanary**. n8n
Cloud lists only community nodes that n8n has verified.

On a self-hosted server, you can also install the package from the command line:

```sh
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install @domaincanary/n8n-nodes-domaincanary
```

Restart n8n after a command-line install. See the n8n documentation on
[installing community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management).

## Check domain

Select **Check domain** to run DomainCanary's free
[email health check](https://domaincanary.com/tools/checkup). It inspects DMARC, SPF, DKIM, report
addresses, MX, SpamCop checks on mail servers, MTA-STS, TLS-RPT, and BIMI. Even if a credential is
attached to the node, **Check domain** never sends it.

Enter a domain in the **Domain** field, or pass one from an earlier node such as
`{{ $json.domain }}`.

You can paste an email address, a sender from the From line, or a web link, and the node sends only
the domain. For `support@example.com`, `https://example.com/pricing`, or
`Service Desk <support@example.com>`, it checks `example.com`. In **Check domain**, subdomains like
`www.example.com` are checked separately, so leave off `www.` to check the root domain.

You can also attach this node to an n8n AI Agent node as a tool.

## What you get back

Each check returns an item with these fields:

| Field                | What it holds                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `domain`             | The checked domain, in lowercase.                                                                                                                                                                                                          |
| `url`                | Opens a fresh check in the browser for the same domain. Save the JSON if you need a point-in-time record.                                                                                                                                  |
| `complete`           | `false` when a DNS lookup didn't finish. An empty `issues` list can still be incomplete, so run the check again.                                                                                                                           |
| `issues`             | Every error and warning, worst first. Each entry has `check`, `level` (`error` or `warn`), and `message`. Selected DMARC and TLS-RPT issues also include `fix`; read `fix.note` before publishing.                                         |
| `checks`             | One entry per check run (`dmarc`, `spf`, `dkim`, `reports`, `mx`, `blocklists`, `mta-sts`, `tls-rpt`, `bimi`), with `status`, `summary`, and optional `detail` (omitted when empty; can hold a DNS record, host list, or address results). |
| `blocklists_checked` | Always lists `["SpamCop"]`. Read `checks.blocklists.status` for the result, which is `unknown` when a mail server's IPv4 address cannot be checked.                                                                                        |

`status` is `ok`, `warn`, `error`, or `unknown`. When a domain has a null MX record or is missing MX
records, `mta-sts` and `tls-rpt` are omitted. Check for optional fields before reading them in a
workflow.

Partial sample result for `example.com`:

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
    }
  ],
  "checks": {
    "dmarc": {
      "status": "ok",
      "summary": "p=reject",
      "detail": "v=DMARC1; p=reject; rua=mailto:dmarc@example.com"
    },
    "spf": { "status": "ok", "summary": "0/10 lookups", "detail": "v=spf1 -all" },
    "dkim": { "status": "error", "summary": "selector google", "detail": "v=DKIM1; p=" }
  },
  "blocklists_checked": ["SpamCop"]
}
```

Message and summary wording can change as checks improve. Branch workflows on `level`, `check`, and
`status`, and forward `message` to people.

## API key

Create a key in [account settings](https://domaincanary.com/dashboard/account/data#api-key). In n8n,
create a **DomainCanary API** credential and paste the key into **API Key**. Keys on the Free plan
and paid plans both pass the connection test.

Use a key from the account that owns the domains you want to manage. If you're a member of another
account, your key still reads and changes only your account.

## Check an SPF change

Test a draft SPF record before you publish it. Enter a **Domain** and the full **Proposed SPF
Record** to check syntax, the 10-lookup limit, and which IP ranges you are adding or removing. This
works free without an account.

Attach a **DomainCanary API** credential (on the Free plan or a paid plan) to also compare removed
ranges against up to 90 days of observed senders in your verified domain's DMARC reports. Branch on
`verdict` (`pass`, `unchanged`, `warn`, or `fail`), review `findings` before publishing, and check
`traffic.reason` when `traffic.checked` is `false`.

## Actions on paid plans

These actions need paid access. Use a key from the account that owns the domains. If you're a member
of another account, your key still reads and changes only your account. See the
[API limits](https://domaincanary.com/docs#endpoints) for per-account quotas.

- **Bulk check** checks DMARC, SPF, and DKIM for 1 to 200 domains at once. Separate names with
  commas, spaces, or new lines, or pass an array expression. Drops a leading `www.` (so
  `www.example.com` becomes `example.com`), removes duplicates, and outputs one item per distinct
  domain with `checked_at` attached.
- **List domains** outputs an item per monitored domain in the account that owns the API key, with
  `name`, `group`, `verified`, and `added_at` in Unix seconds.
- **Add domains** submits up to 100 names at a time and adds domains up to your plan's limit.
  Separate names with commas, spaces, or new lines, or pass an array expression. Drops a leading
  `www.` and deduplicates before adding. On the Business plan and up, set **Group** (up to 80
  characters) to assign new domains to an existing or new group. Check `added` and `skipped` before
  publishing DNS records. When attaching this node to an AI Agent, require approval for the domain
  list and group before running **Add domains**.
- **Get records to publish** takes a monitored domain, such as `{{ $json.name }}` from **List
  domains**. Each record includes `host` (relative to `domain`), `type`, `value`, and `state`
  (`live`, `waiting`, `broken`, or `check failed`). Skip records whose `value` is `null`. If you
  publish a self-managed DMARC TXT record, we can recheck it once per minute while it's pending. For
  hosted DMARC, you'll see the last saved result.

## Webhook alerts

On paid plans, configure webhooks for failing senders, broken DMARC records, or DNS changes in
[notification settings](https://domaincanary.com/dashboard/account/notifications) (see
[webhook documentation](https://domaincanary.com/docs#webhooks)). In n8n, add a **Webhook** node set
to `POST`, publish the workflow so you can use its production HTTPS URL, save the signing secret to
verify deliveries, and press **Send a test**.

## Example workflows

Download a workflow JSON file, import it from the workflow menu in n8n, and select your credentials.
**Check an SPF change** works without an API key.

- [Set up a client domain](https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/examples/client-onboarding.json).
  Enter one new domain. On the Starter plan, clear **Group**. On the Business plan and up, enter a
  group or leave it blank. If the workflow stops before the pause, check `skipped`. During the
  15-minute pause, publish only waiting records with a value.
- [Send a weekly audit to Slack](https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/examples/weekly-audit.json).
  Choose your Slack channel, then save and publish the workflow. Every Monday at 9 a.m., it posts
  domains marked `exposed` or with an SPF error. If you have more than 200 domains, split the list
  into batches first.
- [Check an SPF change](https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/examples/spf-change.json).
  Replace the sample domain and record. Failures stop the workflow, and warnings route to a review
  branch.

## Limits

For **Check domain**, each IP address shares a lookup allowance with the free tools on
domaincanary.com. On an unshared IP address, the allowance covers five checks in a row.

The allowance refills once 10 minutes pass with no check from your address. Each check restarts that
10-minute window, so spacing checks a minute or two apart won't refill it. When the allowance runs
out, the node returns a 429 (too many requests) error. Wait 11 minutes without a check, then retry.

To check a longer list without a paid plan, wrap the node in **Loop Over Items** with a batch size
of 5 and add an 11-minute **Wait** node inside the loop. Checking 50 domains that way takes about
two hours. On n8n Cloud, other workflows can share the same IP address and allowance.

With a key on any plan, you can run 20 SPF checks per 10 minutes and 100 per UTC day. The daily
count resets at midnight UTC. For paid API action quotas, see
[domaincanary.com/docs#endpoints](https://domaincanary.com/docs#endpoints).

## Development

Build and test this package with [Deno](https://deno.com). You don't need npm locally:

```sh
deno task test    # run the test suite
deno task check   # type-check the node
deno task build   # write dist/ for npm
```

Local tests and type checks use a lightweight stub for `n8n-workflow` in `test/`. CI
(`.github/workflows/ci.yml`) installs n8n's linter and TypeScript, runs `n8n-node lint`, and
type-checks against `n8n-workflow`.

## Release

1. Update `version` in `package.json` and `PACKAGE_VERSION` in
   `nodes/DomainCanary/DomainCanaryDescription.ts` to match. Tests fail if they differ.
2. Add the release under **Version history** below, then commit and push to `master` and wait for CI
   to pass.
3. Tag the commit with the version number and push the tag:

   ```sh
   git tag 0.2.0
   git push origin 0.2.0
   ```

Pushing the tag runs `.github/workflows/publish.yml`, which reruns CI, publishes to npm with
provenance, and runs n8n's community package scanner. The comment at the top of `publish.yml` covers
npm setup, including the initial publish.

## Version history

- `0.2.0`: Added **Check an SPF change**, **Bulk check**, **List domains**, **Add domains**, **Get
  records to publish**, API key credentials, and example workflows.
- `0.1.2`: Updated the codex file to match n8n's expected node name.
- `0.1.1`: Initial release with **Check domain**.

## License

MIT. See [LICENSE](https://github.com/domaincanary/domaincanary-n8n-nodes/blob/master/LICENSE).
