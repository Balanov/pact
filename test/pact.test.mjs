import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDemoTrail,
  canonical,
  consentBody,
  digest,
  makeConsent,
  makeOffer,
  makeTrail,
  offerTotal,
  stepDigest,
  verifyTrail,
  verifySignature,
} from "../pact.mjs";

const item = { sku: "KB-87", qty: 2, unit_price: 50, name: "Keyboard" };

test("canonical json is stable regardless of key order", () => {
  assert.equal(canonical({ b: 1, a: [2, { d: 4, c: 3 }] }), canonical({ a: [2, { c: 3, d: 4 }], b: 1 }));
});

test("digest is content addressed and prefix tagged", () => {
  const d = digest({ a: 1 });
  assert.match(d, /^sha256:[0-9a-f]{64}$/);
  assert.equal(d, digest({ a: 1 }));
  assert.notEqual(d, digest({ a: 2 }));
});

test("offer digest covers every commercial term", () => {
  const offer = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [item] });
  assert.equal(offer.offer_digest, digest({ ...offer, offer_digest: undefined }));
  const other = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [{ ...item, unit_price: 51 }] });
  assert.notEqual(offer.offer_digest, other.offer_digest);
});

test("a clean trail verifies", () => {
  const trail = buildDemoTrail({});
  const verdict = verifyTrail(trail, {});
  assert.equal(verdict.ok, true, JSON.stringify(verdict.problems));
  assert.equal(verdict.steps, 4);
});

test("tampering with a settled amount breaks the chain", () => {
  const trail = buildDemoTrail({});
  const copy = JSON.parse(JSON.stringify(trail));
  copy.steps[3].settled_amount = 0.01;
  const verdict = verifyTrail(copy, {});
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.code === "amount_mismatch"));
});

test("tampering with an item breaks the digest", () => {
  const trail = buildDemoTrail({});
  const copy = JSON.parse(JSON.stringify(trail));
  copy.steps[0].items[0].unit_price = 0.01;
  const verdict = verifyTrail(copy, {});
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.code === "digest_mismatch"));
});

test("removing the consent step is rejected", () => {
  const trail = buildDemoTrail({});
  const copy = JSON.parse(JSON.stringify(trail));
  copy.steps = copy.steps.filter((s) => s.kind !== "consent");
  const verdict = verifyTrail(copy, {});
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.code === "missing_consent"));
});

test("consent for another offer does not authorise this commit", () => {
  const offer = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [item] });
  const other = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [{ ...item, qty: 9 }] });
  const consent = makeConsent({ offer: other, approver: "user:local" });
  const commit = {
    kind: "commit",
    offer_digest: offer.offer_digest,
    consent_digest: consent.consent_digest,
    idempotency_key: "idem-1",
    at: null,
  };
  const trail = makeTrail({ offer, consent, commit });
  const verdict = verifyTrail(trail, {});
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.code === "consent_not_bound_to_offer"));
});

test("reusing an idempotency key is rejected", () => {
  const offer = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [item] });
  const consent = makeConsent({ offer, approver: "user:local" });
  const commit = {
    kind: "commit",
    offer_digest: offer.offer_digest,
    consent_digest: consent.consent_digest,
    idempotency_key: "idem-same",
    at: null,
  };
  const copy = { ...commit, at: "2026-01-02T00:00:00Z" };
  const trail = makeTrail({ offer, consent, commit, receipt: null });
  const trail2 = JSON.parse(JSON.stringify(trail));
  trail2.steps.push({ ...copy, prev_digest: stepDigest(trail2.steps[trail2.steps.length - 1]) });
  trail2.steps[trail2.steps.length - 1].commit_digest = stepDigest(trail2.steps[trail2.steps.length - 1]);
  const verdict = verifyTrail(trail2, {});
  assert.ok(verdict.problems.some((p) => p.code === "idempotency_reuse"));
});

test("expired offers are rejected", () => {
  const offer = makeOffer({
    merchant: "https://s.example",
    currency: "EUR",
    items: [item],
    expires_at: "2020-01-01T00:00:00Z",
  });
  const consent = makeConsent({ offer, approver: "user:local" });
  const trail = makeTrail({ offer, consent });
  const verdict = verifyTrail(trail, {});
  assert.ok(verdict.problems.some((p) => p.code === "offer_expired"));
});

test("policy limits are enforced fail closed", () => {
  const trail = buildDemoTrail({});
  const strict = verifyTrail(trail, { max_amount: 1, currency: "EUR" });
  assert.equal(strict.ok, false);
  assert.ok(strict.problems.some((p) => p.code === "policy_max_amount"));
  const wrongCurrency = verifyTrail(trail, { currency: "USD" });
  assert.ok(wrongCurrency.problems.some((p) => p.code === "policy_currency"));
  const foreign = verifyTrail(trail, { allowed_merchants: ["https://other.example"] });
  assert.ok(foreign.problems.some((p) => p.code === "policy_merchant_not_allowed"));
});

test("consent signature verifies and rejects a wrong secret", () => {
  const offer = makeOffer({ merchant: "https://s.example", currency: "EUR", items: [item] });
  const consent = makeConsent({ offer, approver: "user:local", secret: "s3cret" });
  assert.equal(verifySignature(consentBody(consent), consent.signature, "s3cret"), true);
  assert.equal(verifySignature(consentBody(consent), consent.signature, "other"), false);
});

test("signed consent passes policy verification and a wrong secret fails it", () => {
  const trail = buildDemoTrail({ secret: "s3cret" });
  assert.equal(verifyTrail(trail, { consent_secret: "s3cret" }).ok, true);
  const wrong = verifyTrail(trail, { consent_secret: "nope" });
  assert.ok(wrong.problems.some((p) => p.code === "consent_signature_invalid"));
});

test("offer total sums quantity times unit price", () => {
  const offer = makeOffer({
    merchant: "https://s.example",
    currency: "EUR",
    items: [item, { sku: "C", qty: 3, unit_price: 2 }],
  });
  assert.equal(offerTotal(offer), 106);
});
