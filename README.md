<div align="center">
  <img src="docs/readme/hero.png" alt="PACT: quote, consent, commit, receipt, each step hashed and chained to the one before it" width="100%">
  <p><a href="https://github.com/Balanov/pact/actions/workflows/ci.yml"><img src="https://github.com/Balanov/pact/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="MIT license"></a> <a href="https://github.com/Balanov/pact"><img src="https://img.shields.io/github/stars/Balanov/pact?style=flat-square&label=stars" alt="Stars"></a> <a href="https://www.npmjs.com/package/pact-agent-payments"><img src="https://img.shields.io/npm/v/pact-agent-payments.svg" alt="npm"></a></p>
  <p><strong>The contract between an agent that spends money and a merchant that takes it.</strong></p>
  <p>four steps · canonical JSON · SHA-256 · zero dependencies · MIT</p>
  <p>
    <a href="#run">Run</a> ·
    <a href="SPEC.md">Spec</a> ·
    <a href="#conformance">Conformance</a> ·
    <a href="#benchmarks">Benchmarks</a> ·
    <a href="#machine-readable">Machine-readable</a> ·
    <a href="#boundaries">Boundaries</a> ·
    <a href="README_RU.md">Русский</a>
  </p>
</div>

**The problem.** An agent can spend money and hand you a receipt that nobody can check afterwards: every field in it was written by the agent itself.

**What you get.**

- Four steps - quote, consent, commit, receipt - each hashed and chained to the one before it.
- A trail is under two kilobytes and verifies offline, in any language, with no server.
- Conformance vectors: one valid trail and four that must be rejected.
- A reference implementation in Node with zero runtime dependencies.
- An independent verifier in Go, written against the vectors rather than the reference code.
- A CI action that fails the build on any rejection.


An agent can buy things. Nobody can check afterwards what it agreed to.

PACT fixes that with four steps. The merchant quotes exact terms. The payer approves that exact
quote. The agent commits once against it. The merchant returns a receipt. Every step is hashed and
carries the digest of the step before it, so a third party can replay the trail offline, in any
language, without trusting the agent, the merchant or the machine in between.

> **On the name.** PACT here is Protocol for Agent-initiated Commerce Transactions: money, hashed and
> chained. [PACT (Personal Agent Consent & Trust)](https://github.com/openpactprotocol/openpactprotocol)
> is a different project with the same acronym, about permissions rather than money.

## The loop

```text
quote    exact terms + offer_digest        no effects
consent  approval bound to that digest      no effects
commit   offer_digest + consent_digest      one effect, exactly once
receipt  reference + settled amount         evidence, not proof
```

<img src="docs/readme/protocol.svg" alt="PACT: quote, consent, commit, receipt, each step carrying the digest of the step before it" width="100%">

The binding is the point. A consent approves one offer_digest and no other. A receipt has to settle
the quoted total, or the trail does not verify. A commit carries an idempotency key, so it happens
once.

## Run

```bash
npm i -g pact-agent-payments

pact demo                         # build a full trail offline
pact vectors                      # conformance suite
pact bench                        # measured numbers
```

Or run it from a clone, with no install step at all:

```bash
git clone https://github.com/Balanov/pact
cd pact

node pact.mjs demo                         # build a full trail offline
node pact.mjs verify examples/trail.json   # -> VERIFIED
node pact.mjs vectors                      # conformance suite
node pact.mjs bench                        # measured numbers
```

Node.js 20+. No dependencies, no account.

## Wire format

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

Digests are SHA-256 over a canonical JSON encoding: keys sorted, no whitespace, UTF-8, integers
without a fractional part. That is spelled out in [SPEC.md](SPEC.md) so a port in another language
lands on the same bytes.

## Conformance

[vectors/](vectors) holds five executable vectors. One is valid, four must be rejected: expired
offer, tampered amount, missing consent, policy violation.

```bash
node pact.mjs vectors
```

Two implementations already pass them unmodified: [attest](https://github.com/Balanov/attest) in Go
and [pact-store](https://github.com/Balanov/pact-store) in Node. A third one is wanted, in any
language: [pact#2](https://github.com/Balanov/pact/issues/2) has the details.

## Benchmarks

[BENCHMARKS.md](BENCHMARKS.md) has the measured numbers: how fast a trail verifies and how fast a
tampered trail is rejected. They come from `node pact.mjs bench`, and the benchmark runs in CI.

## Machine-readable

The format is meant to be read by machines first. Everything below is generated, not prose.

- [manifest.json](manifest.json) - steps, digest rules, rejection codes, artifacts, endpoints
- [schema/pact.schema.json](schema/pact.schema.json) - JSON Schema for a trail
- [llms.txt](llms.txt) - short index for agents
- [llms-full.txt](llms-full.txt) - the full wire format in one file
- [SKILL.md](SKILL.md) - the agent-facing summary
- [AGENTS.md](AGENTS.md) - how to work in this repository
- [vectors/](vectors) - executable conformance vectors

## Boundaries

PACT provides no payment rail, no card handling, no identity, no authorisation of the human payer,
no refunds, no delivery, no registry, no account, no telemetry, no hosted service.

- A receipt is not proof of settlement.
- A provider_assertion is a reference to evidence held elsewhere, not that evidence.
- A digest binds content, not a person.
- A commit is not a payment.
- An approver is an opaque identifier, not an identity claim.

Verifiers fail closed. Malformed input, unknown step kind, missing digest, policy violation: reject.

## Related

- [attest](https://github.com/Balanov/attest) - independent Go verifier, offline, fail-closed.
- [pact-store](https://github.com/Balanov/pact-store) - reference merchant with a browser demo.
- [pact-conformance](https://github.com/Balanov/pact-conformance) - GitHub Action that verifies a trail in CI.
- [awesome-pact](https://github.com/Balanov/awesome-pact) - implementations, merchants, writing.
- [LATCH](https://github.com/Balanov/latch) - the same shape for calls that move no money.

## Related projects

- [latch](https://github.com/Balanov/latch) - one tiny HTTPS contract between any agent and any service.
- [readiness-probe](https://github.com/Balanov/readiness-probe) - measures what an AI shopping agent can actually read from a storefront.
- [agent-roi](https://github.com/Balanov/agent-roi) - an open ROI calculator for agentic automation.
- [priemka](https://github.com/Balanov/priemka) - acceptance gates for AI systems before production.

- [balanov.pro](https://balanov.pro/ai-agent-platform/) - the wider ecosystem: practical pages on AI agents, contracts and verification (in Russian).

## License

MIT. See [LICENSE](LICENSE). Port it, fork it, break the vectors on purpose and tell me which rule
you broke: [CONTRIBUTING.md](CONTRIBUTING.md).
