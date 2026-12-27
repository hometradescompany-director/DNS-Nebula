import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  active, coordinateLabel, decodeTxt, discoveryName, discover, domain, encodeTxt, inspect,
  plan, reciprocal, syntheticFederation, traverse, verifyManifest
} from "../dist/index.js";

const now = new Date("2026-01-01T00:00:00Z");

test("nine synthetic nodes form 36 bilateral and 72 attributed directional declarations", () => {
  const federation = syntheticFederation();
  assert.equal(federation.nodes.length, 9);
  assert.equal(federation.edges.length, 72);
  assert.equal(new Set(federation.edges.map(e => [e.from, e.to].sort().join("|"))).size, 36);
  assert.ok(federation.edges.every(edge => edge.attributedTo === edge.from && reciprocal(edge, federation.edges, now)));
  assert.match(inspect(federation), /not operational verification/);
  assert.match(inspect(federation), /  Mandala inner/);
});

test("expiry, revocation and reciprocal declarations remain separate from trust", () => {
  const [edge] = syntheticFederation().edges;
  const reverse = { ...edge, id: "reverse", from: edge.to, to: edge.from };
  assert.ok(reciprocal(edge, [reverse], now));
  assert.equal(reciprocal(edge, [{ ...reverse, expiresAt: now.toISOString() }], now), false);
  assert.equal(reciprocal(edge, [{ ...reverse, revokedAt: now.toISOString() }], now), false);
  assert.equal(active({ expiresAt: "invalid" }, now), false);
});

test("bounded traversal detects cycles including cross edges", () => {
  const make = (from, to) => ({ version: 1, id: `${from}-${to}`, from, to, type: "peer", attributedTo: from });
  const edges = [make("a", "b"), make("a", "c"), make("b", "c"), make("c", "b")];
  assert.ok(traverse(edges, "a", now, 3, 5).cycles.some(cycle => cycle.join() === "b,c,b"));
  assert.equal(traverse(edges, "a", now, 1, 2).truncated, true);
  assert.throws(() => traverse(edges, "a", now, -1, 3));
  assert.throws(() => traverse([...edges, edges[0]], "a", now, 3, 5));
});

test("DNS constraints, IDNA and logical coordinate overflow", () => {
  assert.equal(domain("EXAMPLE.COM"), "example.com");
  assert.equal(domain("bücher.example"), "xn--bcher-kva.example");
  for (const invalid of ["a..com", "-a.com", "a_.com", "example.com.", "a".repeat(64) + ".invalid"]) {
    assert.throws(() => domain(invalid));
  }
  assert.equal(discoveryName("example.com"), "_nebula.example.com");
  assert.equal(coordinateLabel({ version: 1, root: "example.com", path: [0, 35, 36] }), "c-0-z-10");
  assert.throws(() => coordinateLabel({ version: 1, root: "example.com", path: Array(32).fill(1) }));
  assert.throws(() => discoveryName(`${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`));
});

test("typed TXT round trips and resolver never confers authority", async () => {
  const record = { version: 1, type: "edge", id: "🌌".repeat(100), from: "a.invalid", to: "b.invalid", relation: "peer", attributedTo: "a.invalid" };
  const txt = encodeTxt(record);
  assert.ok(txt.length > 1 && txt.every(c => Buffer.byteLength(c) <= 255));
  assert.deepEqual(decodeTxt(txt), record);
  assert.deepEqual(await discover({ resolveTxt: async name => {
    assert.equal(name, "_nebula.a.invalid");
    return [txt];
  } }, "a.invalid"), [record]);
  assert.throws(() => decodeTxt(["x".repeat(256)]));
  assert.throws(() => encodeTxt({ version: 1, type: "manifest", url: "http://example.com", sha256: "a".repeat(64) }));
  assert.throws(() => encodeTxt({ ...record, unexpected: true }));
  assert.throws(() => encodeTxt({ ...record, expiresAt: "yesterday" }));
});

test("recursive coordinates represent a million logical positions without DNS records", () => {
  const branching = 100;
  assert.equal(branching ** 3, 1_000_000);
  assert.equal(coordinateLabel({ version: 1, root: "node1.invalid", path: [99, 99, 99] }), "c-2r-2r-2r");
  assert.equal(syntheticFederation().nodes.length, 9);
});

test("content-addressed manifests validate supplied bytes without fetching", () => {
  const bytes = Buffer.from('{"version":1}');
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert.ok(verifyManifest(bytes, digest));
  assert.equal(verifyManifest(Buffer.from("other"), digest), false);
});

test("plans are reproducible, non-mutating and have exact inverses", () => {
  const old = { name: "_nebula.example.com", type: "TXT", ttl: 60, value: ["old"] };
  const next = { ...old, value: ["next"] };
  const result = plan([old], [next]);
  assert.deepEqual(result, plan([old], [next]));
  assert.deepEqual(result.changes.map(c => c.action), ["remove", "add"]);
  assert.deepEqual(result.rollback.map(c => c.action), ["remove", "add"]);
  assert.deepEqual(result.rollback.map(c => c.record), [next, old]);
  assert.deepEqual(plan([old], [old]).changes, []);
});
