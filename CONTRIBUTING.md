# Contributing to PACT

PACT is a format. Contributions that make the format easier to implement correctly, in more
languages, or easier to verify are welcome.

## What helps most

1. **An independent implementation.** Port the verifier to another language, run it against
   `vectors/`, and open a pull request adding the port or a link to it.
2. **A vector that catches a real defect.** Add a trail under `vectors/` that a verifier must
   reject, with a short note on which rule it exercises.
3. **A clearer rule.** If a rule in `SPEC.md` is ambiguous, propose wording that two independent
   implementations would read the same way.

## What does not help

- New dependencies, build steps, registries or hosted services.
- Changes to canonical JSON or to the digest algorithm in wire version 0.1.
- Rules that only make sense for one merchant model.
- Examples without a command that produces them.

## Pull requests

```bash
npm test
npm run vectors
```

Keep the diff focused. Describe the behaviour change and the conformance impact. Do not mix
formatting with semantics.

## License

MIT applies to every file here. Independent implementations do not need a CLA.
