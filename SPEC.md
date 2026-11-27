# PACT — Protocol for Agent-initiated Commerce Transactions

**Wire version 0.1 · implementation 0.1.0 · MIT**

PACT is a four-step contract between an agent that wants to spend money and a merchant that can
take it. Every step is content-addressed, every step is chained to the previous one, and a verifier
can decide whether a trail is genuine without trusting the agent, the merchant, or the process that
produced it.

The format is deliberately small. It is a format, not a product: a merchant implements four
operations, an agent walks them in order, and an auditor can replay the trail later.

---

## 1. The loop

```text
GET  /.well-known/pact.json          -> discovery (optional)
quote    -> exact offer + offer_digest          no effects
consent  -> approval bound to that digest        no effects
commit   -> offer_digest + consent_digest        one effect, exactly once
receipt  -> reference + settled amount           evidence, not proof
```

- A **quote** states the exact commercial terms: merchant, currency, items, quantities, unit
  prices, optional expiry. It carries `offer_digest`, the SHA-256 of its own canonical form.
- A **consent** approves one specific `offer_digest`. It cannot authorise a different offer.
- A **commit** names the offer and the consent it relies on, plus an idempotency key.
- A **receipt** names the commit it settles, the amount actually settled, and the currency. It may
  carry a `provider_assertion` — a reference to evidence held elsewhere (a PSP record, a card
  authorisation id, a delivery record).

Each step carries `prev_digest`: the digest of the previous step. The chain is the point.

---

## 2. Canonical form and digests

Every digest is computed over a **canonical JSON** encoding:

1. object keys are sorted lexicographically;
2. no insignificant whitespace;
3. arrays keep their order;
4. `undefined` members are omitted;
5. the encoding is UTF-8.

```text
digest = "sha256:" + hex( SHA-256( canonical_json(step_body) ) )
```

`step_body` is the step without its own digest field and without `prev_digest`. Binding fields
(`offer_digest` inside a consent, `consent_digest` inside a commit) are **content**, not digest
fields, and are therefore covered by the digest of the step that carries them.

This makes the format reproducible across languages: Go, Rust, TypeScript, Python and any other
implementation that sorts keys and hashes UTF-8 bytes agrees byte for byte.

### Why a chain

A single signature proves that *someone* approved *something*. It does not prove that the offer
was the one that was approved, that the amount charged was the amount quoted, that the commit
happened once, or that nothing was inserted between approval and execution. Chaining the steps
makes each of those facts a local check.

---

## 3. Steps

### 3.1 Offer

```json
{
  "kind": "offer",
  "merchant": "https://shop.example",
  "currency": "EUR",
  "items": [
    { "sku": "KB-87", "qty": 2, "unit_price": 129.0, "name": "Keyboard 87" },
    { "sku": "CABLE-2M", "qty": 1, "unit_price": 8.5, "name": "Cable 2m" }
  ],
  "expires_at": null,
  "idempotency_key": null,
  "created_at": "2026-01-01T00:00:00Z",
  "offer_digest": "sha256:…"
}
```

`expires_at` is optional. When present it is an ISO-8601 instant after which the offer may not be
committed. `idempotency_key` may be set by the agent at quote time and is inherited by the commit.

### 3.2 Consent

```json
{
  "kind": "consent",
  "offer_digest": "sha256:…",
  "approver": "user:local",
  "decided_at": "2026-01-01T00:00:04Z",
  "scope": "commit",
  "consent_digest": "sha256:…",
  "signature": "hmac-sha256:…"
}
```

- `scope` is `"commit"` by default. Other scopes are out of version 0.1.
- `approver` is an opaque identifier chosen by the payer. **It is not an identity claim.** PACT
  does not verify who the human was; that is the job of an identity system.
- `signature` is optional. When present it is `HMAC-SHA256` over the canonical consent body, and
  it authenticates the *content*, not the person.

### 3.3 Commit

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

### 3.4 Receipt

```json
{
  "kind": "receipt",
  "commit_digest": "sha256:…",
  "merchant": "https://shop.example",
  "reference": "PSP-REF-0001",
  "settled_amount": 266.5,
  "currency": "EUR",
  "at": "2026-01-01T00:00:09Z",
  "provider_assertion": null,
  "receipt_digest": "sha256:…"
}
```

`settled_amount` must equal the sum of `qty * unit_price` over the offer. A verifier rejects a
receipt that settles a different amount, and a receipt whose currency differs from the offer.

---

## 4. Trail

```json
{
  "kind": "trail",
  "version": "0.1.0",
  "steps": [ { "kind": "offer" }, { "kind": "consent" }, { "kind": "commit" }, { "kind": "receipt" } ]
}
```

Order is fixed: offer, consent, commit, receipt. Unknown fields are preserved and ignored, so a
newer producer can add fields without breaking an older verifier.

---

## 5. Verification rules

A verifier evaluates a trail and returns **ok** only when every rule below holds. Any violation is
a rejection; there is no partial credit and no warning channel.

| Code | Meaning |
|---|---|
| `empty_trail` | the trail has no steps |
| `unknown_step_kind` | a step is not one of offer, consent, commit, receipt |
| `digest_mismatch` | a step does not hash to its own digest |
| `chain_break` | `prev_digest` does not match the previous step |
| `missing_consent` | a commit exists without a consent |
| `consent_not_bound_to_offer` | the consent approves a different offer |
| `receipt_without_commit` | a receipt exists without a commit |
| `receipt_not_bound_to_commit` | the receipt settles a different commit |
| `amount_mismatch` | settled amount differs from the quoted total |
| `currency_mismatch` | receipt and offer disagree on currency |
| `missing_idempotency_key` | a commit carries no idempotency key |
| `idempotency_reuse` | an idempotency key appears twice |
| `offer_expired` | the offer expired before the trail was verified |
| `consent_signature_invalid` | the consent signature does not verify |
| `policy_max_amount` | the quoted total exceeds the policy limit |
| `policy_currency` | the offer currency is not allowed by policy |
| `policy_merchant_not_allowed` | the merchant is not allowed by policy |
| `policy_missing_step` | a step required by policy is absent |

Policy is supplied by the verifier, never by the trail. A trail cannot grant itself permission.

---

## 6. Security boundary

PACT is a **format**. It deliberately provides no:

- payment rails, card handling, PSP integration or money movement;
- identity, authentication or authorisation of the human payer;
- dispute handling, refunds, chargebacks or settlement finality;
- delivery, manufacturing or any physical outcome;
- registry, account, telemetry, hosted service or automatic installation.

A receipt is **not** proof that money moved. A provider assertion is **not** independent
physical evidence. A digest binds content, not a person. PACT makes the *sequence* checkable; it
does not make the world true.

Implementations must fail closed: on timeout, on malformed input, on unknown step kinds, on a
missing digest — reject, do not guess.

---

## 7. Conformance vectors

`vectors/` contains five executable vectors: a valid trail and four rejected ones (expired offer,
tampered amount, missing consent, policy violation). Any implementation can claim conformance by
passing them:

```bash
node pact.mjs vectors --dir vectors
```

---

## 8. Versioning

The wire version is `0.1`. Producers must preserve unknown fields; verifiers must ignore fields
they do not understand. Breaking changes require a new `kind` or a new major wire version.
