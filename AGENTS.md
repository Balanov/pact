# PACT contributor contract

> Protocol for Agent-initiated Commerce Transactions. Not the same project as PACT (Personal Agent Consent & Trust) by openpactprotocol/openpactprotocol.

## Commands

- Run tests: `npm test`
- Run the conformance vectors: `npm run vectors`
- Build an example trail: `npm run demo`
- Verify the example: `npm run verify`

## Engineering rules

- Node.js 20+ only; runtime dependencies must remain zero.
- Keep the CLI in `pact.mjs` unless a measured constraint forces a split.
- Canonical JSON is part of the wire format: sorted keys, no whitespace, UTF-8. Changing it breaks
  every trail ever produced.
- Unknown fields must be preserved and ignored by verifiers.
- Verification fails closed. Never add a warning channel and never downgrade a rejection.
- Never call a digest a consent, a signature an identity, or a receipt proof of settlement.
- Update `SPEC.md`, `vectors/` and `test/` together.
- Never fabricate conformance results. Every claim in the README must have a command behind it.

## Pull requests

Run `npm test` and `npm run vectors` before submitting. Security reports follow `SECURITY.md`,
not public issues. Independent implementations in other languages are welcome; MIT applies without
a CLA.
