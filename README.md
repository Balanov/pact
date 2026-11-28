<div align="center">
  <img src="docs/readme/hero.png" alt="PACT: quote, consent, commit, receipt - each step hashed and chained to the one before it" width="100%">
</div>

<div align="center">
  <h1>PACT</h1>
  <p><strong>A tiny contract for agent-initiated payments.</strong></p>
  <p>quote · consent · commit · receipt — chained by digests</p>
  <p>
    <a href="#run">Run</a> ·
    <a href="#the-loop">The loop</a> ·
    <a href="SPEC.md">Specification</a> ·
    <a href="#vectors">Conformance vectors</a> ·
    <a href="#adopt">Adopt it</a> ·
    <a href="#boundaries">Boundaries</a> ·
    <a href="README_RU.md">Русский</a>
  </p>
</div>

<div align="center">
  <p><strong>A receipt is not proof. The chain is.</strong></p>
</div>

An agent that can spend money needs one thing the current stack does not give it: a way for
somebody else to check, later, that what happened is what was agreed.

PACT is that format. A merchant states exact terms, the payer approves those exact terms, the
agent commits once against them, and the merchant returns a receipt — with every step hashed and
chained to the one before it. Any verifier can replay the trail and decide whether it is genuine,
without trusting the agent, the merchant, or the machine in between.

It is a **format**, not a service: no account, no registry, no hosted proxy, no telemetry, no
payment rail.

## The loop

```text
quote    exact offer + offer_digest        no effects
consent  approval bound to that digest      no effects
commit   offer_digest + consent_digest      one effect, exactly once
receipt  reference + settled amount         evidence, not proof
```

Each step carries `prev_digest` — the digest of the step before it. Change one amount anywhere
and the chain stops verifying. That single property is what turns "the agent said it bought this"
into something a third party can check.

## Run

No dependencies, no build, no account. Node.js 20+.

```bash
git clone https://github.com/Balanov/pact
cd pact

node pact.mjs demo                        # build a full trail offline
node pact.mjs verify examples/trail.json  # -> VERIFIED
node pact.mjs vectors                     # conformance suite
```

Try to break it — the policy file states what the verifier is allowed to allow:

```bash
node pact.mjs verify examples/trail.json --policy policy.json
```

## The wire format

One offer, one approval, one commit, one receipt — all JSON, all content-addressed:

```json
{
  "kind": "offer",
  "merchant": "https://shop.example",
  "currency": "EUR",
  "items": [{ "sku": "KB-87", "qty": 2, "unit_price": 129.0 }],
  "expires_at": null,
  "offer_digest": "sha256:…"
}
```

The approval names the offer it approves. The commit names both. The receipt names the commit it
settles, and the settled amount must equal the quoted total — a verifier rejects it otherwise.
Full rules: [SPEC.md](SPEC.md).

## Why this exists now

Agent-initiated commerce is being built faster than it is being made checkable. The formats that
describe how an agent *talks* to a shop are numerous; the format that describes how a payment
was *authorised and executed* barely exists, and the few projects in the space are large and
opinionated.

PACT takes the narrowest possible position: four steps, canonical JSON, SHA-256, and rules a
verifier can apply offline. If your agent, your merchant and your auditor all speak PACT, the
trail can be checked by anyone, forever, with no shared infrastructure.

## Conformance vectors

`vectors/` holds five executable vectors — one valid trail and four rejected ones (expired
offer, tampered amount, missing consent, policy violation).

```bash
node pact.mjs vectors
```

Implement it in another language and check yourself against the same vectors. They are the
definition of conformance, not examples of it.

## Adopt it

PACT is designed to be copied, not to be depended on.

**Implement a merchant** — four operations and a digest. Read [SPEC.md](SPEC.md), run the vectors.

**Verify trails** — offline, fail-closed, no network. `node pact.mjs verify` is a few hundred
lines; a Go or Rust port is a weekend.

**Build a domain instance** — this repository is a **GitHub template**. Fork it, rename it for
your domain, keep the vectors, and publish. Instantiation is expected, not forbidden:

```bash
gh repo create my-pact-domain --public --template Balanov/pact
```



## Benchmarks

[BENCHMARKS.md](BENCHMARKS.md) has the measured numbers: how fast a trail verifies, and how fast a
tampered trail is rejected. Both come from `node pact.mjs bench`, and the benchmark runs in CI.

## Machine-readable

The format is meant to be read by machines first. Everything below is generated, not prose:

- [manifest.json](manifest.json) - steps, digest rules, rejection codes, artifacts, endpoints
- [schema/pact.schema.json](schema/pact.schema.json) - JSON Schema for a trail
- [llms.txt](llms.txt) - short index for agents
- [llms-full.txt](llms-full.txt) - the full wire format in one file
- [SKILL.md](SKILL.md) - the agent-facing summary
- [AGENTS.md](AGENTS.md) - how to work in this repository
- [vectors/](vectors) - executable conformance vectors

## Boundaries

PACT provides no payment rail, no card handling, no identity, no authorisation of the human
payer, no refunds or disputes, no delivery, no registry, no account, no telemetry and no hosted
service.

- A receipt is **not** proof that money moved.
- A provider assertion is **not** independent physical evidence.
- A digest binds content, **not a person**.
- A commit is **not** a settlement.

Implementations fail closed. On malformed input, on an unknown step, on a missing digest, on a
policy violation — reject. Never guess.

## Evidence

Every number in this repository comes from a command you can rerun. `node pact.mjs vectors` prints
the conformance result; `npm test` prints the unit results. Nothing here is asserted without a
command behind it.

## Related

- [LATCH](https://github.com/Balanov/latch) — the same four-step shape for agent↔service calls
  that do not move money.
- [verdict](https://github.com/Balanov/verdict) — semantic verification for agent tool calls.

- [pact-conformance](https://github.com/Balanov/pact-conformance) — a GitHub Action that verifies a payment trail in CI and ships a badge.
- [awesome-pact](https://github.com/Balanov/awesome-pact) — implementations, merchants, adapters and writing about verifiable agent payments. Add yours in one line.
- [readiness-probe](https://github.com/Balanov/readiness-probe) — what an AI shopping agent can
  actually read from a storefront.

## License

MIT. See [LICENSE](LICENSE). Contributions welcome: [CONTRIBUTING.md](CONTRIBUTING.md).
