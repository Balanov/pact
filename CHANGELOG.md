# Changelog

## 0.1.0 — 2026-11-27

First public wire version.

- Four steps: `offer`, `consent`, `commit`, `receipt`.
- Canonical JSON encoding and SHA-256 content digests.
- Chained steps via `prev_digest`; every step carries its own digest.
- Consent binding: a consent approves exactly one `offer_digest`.
- Optional HMAC-SHA256 consent signature over the canonical consent body.
- Idempotency keys required on commit; reuse is rejected.
- Offline fail-closed verification with a policy file.
- Five conformance vectors under `vectors/`.
- Node.js 20+ CLI with zero runtime dependencies.
