# Security policy

## Reporting

Report a vulnerability privately through GitHub's security advisory form for this repository.
Do not open a public issue for an unfixed vulnerability.

Include: affected version, a minimal reproduction, and the impact you observed.

## Threat model

PACT carries **no secrets and no credentials**. Trails are public, hashable records of commercial
terms. If you find a trail that leaks a secret, that is a defect in the producer, and it is worth
reporting.

## Known boundaries

These are design decisions, not defects:

- PACT does not authenticate the human payer. `approver` is an opaque identifier.
- PACT does not move money. A receipt is not proof of settlement.
- A `provider_assertion` is a reference to evidence held elsewhere, not that evidence.
- Replaying a valid trail does not prove the effects happened; it proves the record is internally
  consistent.

## Trust guidance for verifiers

- Verify before acting, not after.
- Treat an unknown step kind as a rejection, never as a pass.
- Reject on timeout, malformed input, missing digest, or policy violation.
- Do not "repair" a broken chain. Reject and report.
