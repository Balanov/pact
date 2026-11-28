# PACT — agent payment trail format

> Protocol for Agent-initiated Commerce Transactions. Not the same project as PACT (Personal Agent Consent & Trust) by openpactprotocol/openpactprotocol.

Use this when an agent is about to move money, and someone may later need to prove what was
agreed, by whom, for how much, and exactly once.

## The four steps

1. **quote** — the merchant states exact terms and returns `offer_digest`. No effects.
2. **consent** — the payer approves that exact `offer_digest`. No effects.
3. **commit** — the agent submits `offer_digest` + `consent_digest` + an idempotency key. One
   effect, exactly once.
4. **receipt** — the merchant returns a reference and the settled amount.

## Rules an agent must not break

- Never commit an offer that has no consent, or a consent for a different offer.
- Never reuse an idempotency key.
- Never treat a receipt as proof of delivery, or a provider assertion as independent evidence.
- Never present a digest as a signature of a person.

## Verify before you claim

```bash
node pact.mjs verify trail.json --policy policy.json --json
```

Exit code 0 means the trail is internally consistent and permitted. Exit code 1 means reject and
do not act. There is no third state.

## Minimal commit payload

```json
{
  "kind": "commit",
  "offer_digest": "sha256:…",
  "consent_digest": "sha256:…",
  "idempotency_key": "idem-0001",
  "at": "2026-01-01T00:00:05Z",
  "commit_digest": "sha256:…"
}
```

Canonical JSON: sorted keys, no whitespace, UTF-8. Digest = `"sha256:" + hex(SHA-256(canonical))`.

Full specification: [SPEC.md](SPEC.md).
