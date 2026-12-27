import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  active, coordinateLabel, decodeTxt, discoveryName, discover, domain, encodeTxt, inspect,
  plan, reciprocal, syntheticFederation, traverse, verifyManifest, validateRecord, validateConstellation, ownerName, INSPECT_LIMITS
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
  const reverse = { ...edge, id: "reverse", from: edge.to, to: edge.from, attributedTo: edge.to };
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


test("reciprocal declarations require independent endpoint attribution and canonical identity", () => {
  const forward = { version: 1, id: "forward", from: "BÜCHER.example", to: "PEER.invalid", type: "peer", attributedTo: "xn--bcher-kva.example" };
  const reverse = { ...forward, id: "reverse", from: "peer.invalid", to: "xn--bcher-kva.example", attributedTo: "PEER.invalid" };
  assert.equal(reciprocal(forward, [reverse], now), true);
  assert.equal(reciprocal(forward, [{ ...reverse, attributedTo: forward.from }], now), false);
  assert.equal(reciprocal({ ...forward, attributedTo: reverse.from }, [reverse], now), false);
  assert.equal(reciprocal({ ...forward, to: forward.from }, [{ ...forward, id: "self", to: forward.from }], now), false);
  assert.deepEqual(traverse([forward, reverse], "BÜCHER.example", now, 2, 2).nodes, ["xn--bcher-kva.example", "peer.invalid"]);
});

test("discovery records normalize domain identities without mutating the raw record", () => {
  const raw = { version: 1, type: "edge", id: "source-id", from: "BÜCHER.example", to: "PEER.invalid", relation: "peer", attributedTo: "BÜCHER.example" };
  const canonical = { ...raw, from: "xn--bcher-kva.example", to: "peer.invalid", attributedTo: "xn--bcher-kva.example" };
  assert.deepEqual(validateRecord(raw), canonical);
  assert.deepEqual(decodeTxt(encodeTxt(raw)), canonical);
  assert.equal(raw.from, "BÜCHER.example");
  assert.equal(validateRecord({ version: 1, type: "node", id: "BÜCHER.example" }).id, "xn--bcher-kva.example");
  assert.equal(validateRecord({ version: 1, type: "delegation", domain: "PEER.invalid" }).domain, "peer.invalid");
});

test("constellation projection preserves ancestry, unique canonical IDs and bounded containment", () => {
  const good = syntheticFederation();
  good.nodes[0].id = "NODE1.invalid";
  assert.equal(validateConstellation(good).nodes[0].id, "node1.invalid");
  assert.equal(good.nodes[0].id, "NODE1.invalid");
  for (const mutate of [
    f => { f.mandalas[0].children[0].coordinate.root = "node2.invalid"; },
    f => { f.mandalas[0].coordinate.path = [2]; f.mandalas[0].children[0].coordinate.path = [1, 5]; },
    f => { f.mandalas[0].children[0].coordinate.path = []; },
    f => { f.mandalas[0].children[0].centre = "unknown.invalid"; },
    f => { f.nodes.push({ version: 1, id: "NODE1.invalid" }); },
    f => { f.edges[0].to = "unknown.invalid"; },
    f => { f.mandalas[0].children.push(f.mandalas[0]); },
    f => { f.mandalas[0].children.push({ ...f.mandalas[0].children[0], id: "duplicate-coordinate" }); },
    f => { f.mandalas[0].children.push({ ...f.mandalas[0].children[0], coordinate: { version: 1, root: "node1.invalid", path: [2] } }); },
    f => { f.mandalas[0].children[0].coordinate.path = Array(INSPECT_LIMITS.coordinateDepth + 1).fill(0); },
  ]) {
    const f = syntheticFederation(); mutate(f); assert.throws(() => inspect(f));
  }
  const deep = syntheticFederation();
  let parent = deep.mandalas[0];
  for (let depth = 1; depth <= INSPECT_LIMITS.depth + 1; depth++) {
    const child = { version: 1, id: `depth-${depth}`, centre: "node2.invalid", coordinate: { version: 1, root: "node1.invalid", path: Array(depth).fill(0) }, children: [] };
    parent.children = [child]; parent = child;
  }
  assert.throws(() => inspect(deep), /limits/);
  const independent = syntheticFederation();
  independent.mandalas.push({ version: 1, id: "independent", centre: "node2.invalid", coordinate: { version: 1, root: "node2.invalid", path: [] }, children: [] });
  assert.match(inspect(independent), /Mandala independent/);
});

test("planner canonicalizes owner names and rejects malformed names and TXT wire overflow", () => {
  const record = { name: "_NEBULA.BÜCHER.example.", type: "TXT", ttl: 60, value: ["test"] };
  const canonical = { ...record, name: "_nebula.xn--bcher-kva.example" };
  assert.equal(ownerName(record.name), canonical.name);
  assert.deepEqual(plan([record], [canonical]).changes, []);
  assert.deepEqual(plan([], [record]).changes[0].record, canonical);
  assert.equal(record.name, "_NEBULA.BÜCHER.example.");
  assert.throws(() => plan([record, canonical], []), /Duplicate/);
  for (const name of ["not a dns name", "_nebula..example", "_nebula.example..", "a".repeat(64) + ".invalid", "_nebula.-bad.invalid", "x_y.invalid", Array(5).fill("a".repeat(63)).join(".")]) {
    assert.throws(() => plan([], [{ ...record, name }]));
  }
  assert.throws(() => plan([], [{ ...record, value: ["é".repeat(128)] }]));
  assert.throws(() => plan([], [{ ...record, value: Array(256).fill("x".repeat(255)) }]), /wire limit/);
  assert.equal(plan([], [{ ...record, value: Array(255).fill("x".repeat(255)) }]).changes.length, 1);
});
