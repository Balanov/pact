# Benchmarks

Measured with `node pact.mjs bench --rounds 3000`. Reproduce it yourself:

```bash
node pact.mjs bench --rounds 3000
```

| Measurement | Value |
|---|---|
| Trails verified | 3000 of 3000 |
| Tampered trails rejected | 3000 of 3000 |
| Trail size | 1670 bytes |
| Verification | 0.0213 ms per trail |
| Throughput | 46867 trails per second |
| Throughput | 74.64 MB per second |
| Tamper detection | 0.0177 ms per trail |
| Runtime | Node v24.21.0 |

Every number above comes from the command above. The benchmark runs in CI, so a change that
moves these numbers shows up as a failing run.
