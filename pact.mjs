#!/usr/bin/env node
/**
 * PACT — a tiny contract for agent-initiated payments.
 *
 * quote -> consent -> commit -> receipt, chained by digests.
 * A receipt is not proof. The chain is.
 *
 * MIT. Zero runtime dependencies. Node.js 20+.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = "0.1.0";
const HERE = dirname(fileURLToPath(import.meta.url));

/* ---------------------------------------------------------------- canonical json */

export function canonical(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

export function digest(value) {
  return "sha256:" + createHash("sha256").update(canonical(value), "utf8").digest("hex");
}

export function sign(body, secret) {
  return "hmac-sha256:" + createHmac("sha256", secret).update(canonical(body), "utf8").digest("hex");
}

export function verifySignature(body, signature, secret) {
  if (!signature) return false;
  const expected = sign(body, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/* ---------------------------------------------------------------- steps */

const OWN_DIGEST_KEY = {
  offer: "offer_digest",
  consent: "consent_digest",
  commit: "commit_digest",
  receipt: "receipt_digest",
};

export function stepBody(step) {
  const copy = { ...step };
  delete copy.prev_digest;
  const own = OWN_DIGEST_KEY[step.kind];
  if (own) delete copy[own];
  return copy;
}

export function consentBody(consent) {
  const copy = { ...consent };
  delete copy.signature;
  return stepBody(copy);
}

export function stepDigest(step) {
  return digest(stepBody(step));
}

export function offerTotal(offer) {
  return (offer.items || []).reduce((sum, item) => sum + Number(item.unit_price) * Number(item.qty), 0);
}

export function makeOffer(input) {
  const body = {
    kind: "offer",
    merchant: input.merchant,
    currency: input.currency,
    items: input.items.map((i) => ({
      sku: i.sku,
      qty: Number(i.qty),
      unit_price: Number(i.unit_price),
      name: i.name ?? null,
    })),
    expires_at: input.expires_at ?? null,
    idempotency_key: input.idempotency_key ?? null,
    created_at: input.created_at ?? null,
  };
  return { ...body, offer_digest: digest(body) };
}

export function makeConsent(input) {
  const body = {
    kind: "consent",
    offer_digest: input.offer.offer_digest,
    approver: input.approver ?? null,
    decided_at: input.decided_at ?? null,
    scope: input.scope ?? "commit",
  };
  const consent = { ...body, consent_digest: digest(body) };
  if (input.secret) consent.signature = sign(body, input.secret);
  return consent;
}

export function makeCommit(input) {
  const body = {
    kind: "commit",
    offer_digest: input.offer.offer_digest,
    consent_digest: input.consent.consent_digest,
    idempotency_key: input.idempotency_key ?? null,
    at: input.at ?? null,
  };
  return { ...body, commit_digest: digest(body) };
}

export function makeReceipt(input) {
  const body = {
    kind: "receipt",
    commit_digest: input.commit.commit_digest,
    merchant: input.merchant,
    reference: input.reference,
    settled_amount: Number(input.settled_amount),
    currency: input.currency,
    at: input.at ?? null,
    provider_assertion: input.provider_assertion ?? null,
  };
  return { ...body, receipt_digest: digest(body) };
}

export function makeTrail(parts) {
  const ordered = ["offer", "consent", "commit", "receipt"]
    .map((kind) => parts[kind])
    .filter(Boolean);
  let prev = null;
  const steps = [];
  for (const part of ordered) {
    const step = { ...part, prev_digest: prev };
    const d = stepDigest(step);
    const own = OWN_DIGEST_KEY[step.kind];
    if (own) step[own] = d;
    steps.push(step);
    prev = d;
  }
  return { kind: "trail", version: VERSION, steps };
}

/* ---------------------------------------------------------------- verification */

export function verifyTrail(trail, policy = {}, now = Date.now()) {
  const problems = [];
  const push = (code, detail) => problems.push(detail === undefined ? { code } : { code, detail });
  const steps = Array.isArray(trail?.steps) ? trail.steps : [];
  if (steps.length === 0) {
    push("empty_trail");
    return { ok: false, problems, steps: 0 };
  }
  let prev = null;
  const byKind = {};
  const idempotency = new Set();
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const computed = stepDigest(step);
    const own = OWN_DIGEST_KEY[step.kind];
    if (!own) push("unknown_step_kind", "step " + i);
    else if (step[own] !== computed) push("digest_mismatch", "step " + i + " (" + (step.kind || "?") + ")");
    if ((step.prev_digest ?? null) !== prev) push("chain_break", "step " + i + " (" + (step.kind || "?") + ")");
    prev = computed;
    if (step.kind) byKind[step.kind] = step;
    if (step.kind === "commit" && policy.require_idempotency !== false) {
      if (!step.idempotency_key) push("missing_idempotency_key", "step " + i);
      else if (idempotency.has(step.idempotency_key)) push("idempotency_reuse", "step " + i);
      else idempotency.add(step.idempotency_key);
    }
    if (step.kind === "offer" && step.expires_at && Date.parse(step.expires_at) < now) {
      push("offer_expired", "step " + i);
    }
  }
  const offer = byKind.offer;
  const consent = byKind.consent;
  const commit = byKind.commit;
  const receipt = byKind.receipt;
  if (commit) {
    if (!consent) push("missing_consent");
    else if (consent.offer_digest !== commit.offer_digest) push("consent_not_bound_to_offer");
    if (policy.require_consent !== false && !consent) push("consent_required");
  }
  if (receipt) {
    if (!commit) push("receipt_without_commit");
    else if (receipt.commit_digest !== commit.commit_digest) push("receipt_not_bound_to_commit");
    if (offer) {
      const total = offerTotal(offer);
      if (Math.abs(total - Number(receipt.settled_amount)) > 0.005) {
        push("amount_mismatch", total + " offered vs " + receipt.settled_amount + " settled");
      }
      if (offer.currency !== receipt.currency) push("currency_mismatch", offer.currency + " vs " + receipt.currency);
    }
  }
  if (consent && policy.consent_secret) {
    if (!verifySignature(consentBody(consent), consent.signature, policy.consent_secret)) {
      push("consent_signature_invalid");
    }
  }
  if (offer && policy.max_amount !== undefined && policy.max_amount !== null) {
    if (offerTotal(offer) > Number(policy.max_amount)) push("policy_max_amount", "limit " + policy.max_amount);
  }
  if (offer && policy.currency && offer.currency !== policy.currency) push("policy_currency", offer.currency);
  if (offer && Array.isArray(policy.allowed_merchants) && policy.allowed_merchants.length > 0
      && !policy.allowed_merchants.includes(offer.merchant)) {
    push("policy_merchant_not_allowed", offer.merchant);
  }
  if (policy.required_steps) {
    for (const kind of policy.required_steps) if (!byKind[kind]) push("policy_missing_step", kind);
  }
  return { ok: problems.length === 0, problems, steps: steps.length };
}

/* ---------------------------------------------------------------- demo + vectors */

export function buildDemoTrail(options = {}) {
  const at = options.at ?? "2026-01-01T00:00:00Z";
  const offer = makeOffer({
    merchant: options.merchant ?? "https://shop.example",
    currency: options.currency ?? "EUR",
    items: options.items ?? [
      { sku: "KB-87", qty: 1, unit_price: 129.0, name: "Keyboard 87" },
      { sku: "CABLE-2M", qty: 2, unit_price: 8.5, name: "Cable 2m" },
    ],
    expires_at: options.expires_at ?? null,
    created_at: at,
  });
  const consent = makeConsent({ offer, approver: "user:local", secret: options.secret ?? null, decided_at: at });
  const commit = makeCommit({
    offer,
    consent,
    idempotency_key: options.idempotency_key ?? "idem-0001",
    at,
  });
  const receipt = makeReceipt({
    commit,
    merchant: offer.merchant,
    reference: options.reference ?? "PSP-REF-0001",
    settled_amount: offerTotal(offer),
    currency: offer.currency,
    at,
    provider_assertion: options.provider_assertion ?? null,
  });
  return makeTrail({ offer, consent, commit, receipt });
}

/* ---------------------------------------------------------------- cli */

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  const dir = dirname(path);
  if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function parseItems(specs) {
  return specs.map((spec) => {
    const [sku, qty, price, name] = spec.split(":");
    return { sku, qty: Number(qty), unit_price: Number(price), name: name ?? null };
  });
}

function flag(args, name, fallback = null) {
  const i = args.indexOf("--" + name);
  if (i === -1) return fallback;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) return true;
  return value;
}

const HELP = [
  "PACT " + VERSION + " — a tiny contract for agent-initiated payments.",
  "",
  "Usage:",
  "  pact quote   --merchant URL --currency CUR --item sku:qty:price[:name] [--item ...] [--expires ISO]",
  "                [--idempotency KEY] --out offer.json",
  "  pact consent --offer offer.json [--approver ID] [--secret S] --out consent.json",
  "  pact commit  --offer offer.json --consent consent.json [--idempotency KEY] --out commit.json",
  "  pact receipt --commit commit.json --merchant URL --reference REF --settled AMOUNT",
  "                --currency CUR [--assertion REF] --out receipt.json",
  "  pact trail   --offer offer.json --consent consent.json --commit commit.json --receipt receipt.json",
  "                [--out trail.json]",
  "  pact verify  trail.json [--policy policy.json] [--json]",
  "  pact demo    [--out examples/trail.json]",
  "  pact vectors [--dir vectors]",
  "",
  "Exit codes: 0 verified, 1 failed, 2 usage error.",
].join("\n");

function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help") {
    process.stdout.write(HELP + "\n");
    return 0;
  }
  if (command === "demo") {
    const expires = flag(args, "expires", null);
    const trail = buildDemoTrail({
      expires_at: expires === null ? null : expires,
      at: new Date().toISOString(),
    });
    const out = flag(args, "out", join(HERE, "examples", "trail.json"));
    writeJson(out, trail);
    const verdict = verifyTrail(trail, {});
    process.stdout.write("trail written: " + out + "\n");
    process.stdout.write("verified: " + (verdict.ok ? "yes" : "no") + "\n");
    return verdict.ok ? 0 : 1;
  }
  if (command === "quote") {
    const items = [];
    for (let i = 0; i < args.length; i += 1) if (args[i] === "--item") items.push(parseItems([args[i + 1]])[0]);
    if (items.length === 0) {
      process.stderr.write("quote needs at least one --item sku:qty:price\n");
      return 2;
    }
    const offer = makeOffer({
      merchant: flag(args, "merchant"),
      currency: flag(args, "currency", "EUR"),
      items,
      expires_at: flag(args, "expires", null),
      idempotency_key: flag(args, "idempotency", null),
      created_at: new Date().toISOString(),
    });
    const out = flag(args, "out", "offer.json");
    writeJson(out, offer);
    process.stdout.write("offer_digest " + offer.offer_digest + "\n");
    return 0;
  }
  if (command === "consent") {
    const offer = readJson(flag(args, "offer"));
    const consent = makeConsent({
      offer,
      approver: flag(args, "approver", "user:local"),
      secret: flag(args, "secret", null),
      decided_at: new Date().toISOString(),
    });
    writeJson(flag(args, "out", "consent.json"), consent);
    process.stdout.write("consent_digest " + consent.consent_digest + "\n");
    return 0;
  }
  if (command === "commit") {
    const offer = readJson(flag(args, "offer"));
    const consent = readJson(flag(args, "consent"));
    const commit = makeCommit({
      offer,
      consent,
      idempotency_key: flag(args, "idempotency", offer.idempotency_key ?? "idem-" + Date.now()),
      at: new Date().toISOString(),
    });
    writeJson(flag(args, "out", "commit.json"), commit);
    process.stdout.write("commit_digest " + commit.commit_digest + "\n");
    return 0;
  }
  if (command === "receipt") {
    const commit = readJson(flag(args, "commit"));
    const offer = readJson(flag(args, "offer", "offer.json"));
    const receipt = makeReceipt({
      commit,
      merchant: flag(args, "merchant", offer.merchant),
      reference: flag(args, "reference", "PSP-REF-" + Date.now()),
      settled_amount: Number(flag(args, "settled", offerTotal(offer))),
      currency: flag(args, "currency", offer.currency),
      at: new Date().toISOString(),
      provider_assertion: flag(args, "assertion", null),
    });
    writeJson(flag(args, "out", "receipt.json"), receipt);
    process.stdout.write("receipt_digest " + receipt.receipt_digest + "\n");
    return 0;
  }
  if (command === "trail") {
    const trail = makeTrail({
      offer: readJson(flag(args, "offer")),
      consent: readJson(flag(args, "consent")),
      commit: readJson(flag(args, "commit")),
      receipt: flag(args, "receipt") ? readJson(flag(args, "receipt")) : null,
    });
    const out = flag(args, "out", "trail.json");
    writeJson(out, trail);
    process.stdout.write("trail written: " + out + "\n");
    return 0;
  }
  if (command === "bench") {
    const rounds = Number(flag(args, "rounds", 2000));
    const trail = buildDemoTrail({});
    const bytes = Buffer.byteLength(JSON.stringify(trail));
    const t0 = process.hrtime.bigint();
    let verified = 0;
    for (let i = 0; i < rounds; i += 1) {
      if (verifyTrail(trail, {}).ok) verified += 1;
    }
    const t1 = process.hrtime.bigint();
    const tampered = JSON.parse(JSON.stringify(trail));
    tampered.steps[3].settled_amount = 1;
    const t2 = process.hrtime.bigint();
    let detected = 0;
    for (let i = 0; i < rounds; i += 1) {
      if (!verifyTrail(tampered, {}).ok) detected += 1;
    }
    const t3 = process.hrtime.bigint();
    const msValid = Number(t1 - t0) / 1e6;
    const msTampered = Number(t3 - t2) / 1e6;
    const out = {
      rounds,
      trail_bytes: bytes,
      verified,
      tampered_detected: detected,
      verify_ms_total: Math.round(msValid * 1000) / 1000,
      verify_ms_per_trail: Math.round((msValid / rounds) * 10000) / 10000,
      verify_trails_per_sec: Math.round(rounds / (msValid / 1000)),
      verify_mb_per_sec: Math.round((rounds * bytes / 1048576) / (msValid / 1000) * 100) / 100,
      tamper_detect_ms_per_trail: Math.round((msTampered / rounds) * 10000) / 10000,
      node: process.version,
    };
    process.stdout.write(JSON.stringify(out, null, 2) + "\n");
    return verified === rounds && detected === rounds ? 0 : 1;
  }
  if (command === "verify") {
    const path = args[0];
    if (!path) {
      process.stderr.write("verify needs a trail file\n");
      return 2;
    }
    const policy = flag(args, "policy") ? readJson(flag(args, "policy")) : {};
    const trail = readJson(path);
    const verdict = verifyTrail(trail, policy);
    if (flag(args, "json")) {
      process.stdout.write(JSON.stringify(verdict, null, 2) + "\n");
    } else {
      process.stdout.write((verdict.ok ? "VERIFIED" : "REJECTED") + " (" + verdict.steps + " steps)\n");
      for (const problem of verdict.problems) {
        process.stdout.write("  - " + problem.code + (problem.detail ? ": " + problem.detail : "") + "\n");
      }
    }
    return verdict.ok ? 0 : 1;
  }
  if (command === "vectors") {
    const dir = flag(args, "dir", join(HERE, "vectors"));
    let failed = 0;
    let total = 0;
    for (const name of ["valid", "expired", "tampered", "no-consent", "policy-violation"]) {
      const file = join(dir, name + ".json");
      if (!existsSync(file)) continue;
      const vector = readJson(file);
      total += 1;
      const verdict = verifyTrail(vector.trail, vector.policy ?? {});
      const expected = vector.expect === "valid";
      if (verdict.ok !== expected) {
        failed += 1;
        process.stdout.write("FAIL " + name + " expected " + vector.expect + " got " + (verdict.ok ? "valid" : "invalid") + "\n");
      } else {
        process.stdout.write("ok   " + name + "\n");
      }
    }
    process.stdout.write(total + " vectors, " + failed + " failed\n");
    return failed === 0 ? 0 : 1;
  }
  process.stderr.write("unknown command: " + command + "\n\n" + HELP + "\n");
  return 2;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write("pact: " + (error && error.message ? error.message : String(error)) + "\n");
    process.exitCode = 2;
  }
}
