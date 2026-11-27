import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoTrail } from "../pact.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const VEC = join(HERE, "..", "vectors");
mkdirSync(VEC, { recursive: true });

function write(name, obj) {
  writeFileSync(join(VEC, name), JSON.stringify(obj, null, 2) + "\n", "utf8");
}

const trail = buildDemoTrail({});
write("valid.json", { name: "valid", expect: "valid", policy: {}, trail });

const expired = buildDemoTrail({ expires_at: "2020-01-01T00:00:00Z" });
write("expired.json", { name: "expired", expect: "invalid", policy: {}, trail: expired });

const tampered = JSON.parse(JSON.stringify(trail));
tampered.steps[3].settled_amount = 1.0;
write("tampered.json", { name: "tampered", expect: "invalid", policy: {}, trail: tampered });

const noconsent = JSON.parse(JSON.stringify(trail));
noconsent.steps = noconsent.steps.filter((s) => s.kind !== "consent");
write("no-consent.json", { name: "no-consent", expect: "invalid", policy: {}, trail: noconsent });

write("policy-violation.json", {
  name: "policy-violation",
  expect: "invalid",
  policy: { max_amount: 1, currency: "EUR" },
  trail,
});

console.log("vectors written");

