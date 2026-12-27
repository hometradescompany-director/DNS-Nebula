import { active, type Constellation, type Edge, type Mandala } from "./model.js";
import { domain } from "./dns.js";

function canonicalEdge(edge: Edge): Edge {
  if (edge.version !== 1 || !edge.id || !edge.type) throw new Error("Invalid edge");
  return { ...edge, from: domain(edge.from), to: domain(edge.to), attributedTo: domain(edge.attributedTo) };
}

export function reciprocal(edge: Edge, edges: readonly Edge[], at: Date): boolean {
  const forward = canonicalEdge(edge);
  // Matching independently attributed declarations, not authenticated ownership.
  if (forward.from === forward.to || forward.attributedTo !== forward.from || !active(forward, at)) return false;
  return edges.some(candidate => {
    const other = canonicalEdge(candidate);
    return other.id !== forward.id && other.from === forward.to && other.to === forward.from &&
      other.attributedTo === other.from && other.type === forward.type && active(other, at);
  });
}

export interface Traversal {
  nodes: string[];
  edges: Edge[];
  cycles: string[][];
  truncated: boolean;
}

export function traverse(edges: readonly Edge[], start: string, at: Date, maxDepth: number, maxNodes: number): Traversal {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || !Number.isSafeInteger(maxNodes) || maxNodes < 1) {
    throw new Error("Invalid traversal bounds");
  }
  if (new Set(edges.map(edge => edge.id)).size !== edges.length) throw new Error("Duplicate edge ID");
  start = domain(start);
  const sorted = edges.map(canonicalEdge).filter(edge => active(edge, at)).sort((a, b) =>
    a.from.localeCompare(b.from, "en") || a.to.localeCompare(b.to, "en") || a.id.localeCompare(b.id, "en")
  );
  const nodes = [start];
  const visited = new Set(nodes);
  const included = new Map<string, Edge>();
  const queue: { node: string; path: string[] }[] = [{ node: start, path: [start] }];
  let truncated = false;
  for (let i = 0; i < queue.length; i++) {
    const { node, path } = queue[i];
    for (const edge of sorted.filter(e => e.from === node)) {
      if (path.length - 1 >= maxDepth) { truncated = true; continue; }
      if (!visited.has(edge.to)) {
        if (visited.size >= maxNodes) { truncated = true; continue; }
        visited.add(edge.to);
        nodes.push(edge.to);
        queue.push({ node: edge.to, path: [...path, edge.to] });
      }
      included.set(edge.id, edge);
    }
  }
  const cycles: string[][] = [];
  const done = new Set<string>();
  const stack: { node: string; next: number; outgoing: Edge[] }[] = [];
  const adjacency = (node: string): Edge[] => [...included.values()].filter(edge => edge.from === node);
  for (const root of nodes) {
    if (done.has(root)) continue;
    stack.push({ node: root, next: 0, outgoing: adjacency(root) });
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.next === frame.outgoing.length) { done.add(frame.node); stack.pop(); continue; }
      const target = frame.outgoing[frame.next++].to;
      const ancestor = stack.findIndex(entry => entry.node === target);
      if (ancestor !== -1) cycles.push([...stack.slice(ancestor).map(entry => entry.node), target]);
      else if (!done.has(target)) stack.push({ node: target, next: 0, outgoing: adjacency(target) });
    }
  }
  return { nodes, edges: [...included.values()], cycles, truncated };
}

/** Bounded domain-specific validation for the projection, not permission or schema authentication. */
export const INSPECT_LIMITS = Object.freeze({ nodes: 4096, edges: 16384, mandalas: 4096, depth: 64, coordinateDepth: 128 });

export function validateConstellation(constellation: Constellation): Constellation {
  if (constellation.version !== 1 || !constellation.id || !Array.isArray(constellation.nodes) ||
      !Array.isArray(constellation.edges) || !Array.isArray(constellation.mandalas)) throw new Error("Invalid constellation");
  if (constellation.nodes.length > INSPECT_LIMITS.nodes || constellation.edges.length > INSPECT_LIMITS.edges) throw new Error("Constellation exceeds projection limits");
  const nodeIds = new Set<string>();
  const nodes = constellation.nodes.map(node => {
    if (node.version !== 1) throw new Error("Invalid node version");
    const id = domain(node.id);
    if (nodeIds.has(id)) throw new Error("Duplicate canonical node ID");
    nodeIds.add(id);
    return { ...node, id };
  });
  const edgeIds = new Set<string>();
  const edges = constellation.edges.map(edge => {
    const normalized = canonicalEdge(edge);
    if (edgeIds.has(normalized.id)) throw new Error("Duplicate edge ID");
    if (!nodeIds.has(normalized.from) || !nodeIds.has(normalized.to) || !nodeIds.has(normalized.attributedTo)) throw new Error("Unknown edge node");
    edgeIds.add(normalized.id);
    return normalized;
  });
  const mandalaIds = new Set<string>();
  const coordinates = new Set<string>();
  const seen = new Set<Mandala>();
  const walk = (mandala: Mandala, depth: number, parent?: Mandala["coordinate"]): Mandala => {
    if (depth > INSPECT_LIMITS.depth || seen.size >= INSPECT_LIMITS.mandalas) throw new Error("Mandala exceeds projection limits");
    if (seen.has(mandala)) throw new Error("Repeated or cyclic mandala");
    seen.add(mandala);
    if (mandala.version !== 1 || !mandala.id || !Array.isArray(mandala.children) || mandalaIds.has(mandala.id)) throw new Error("Invalid or duplicate mandala");
    mandalaIds.add(mandala.id);
    const centre = domain(mandala.centre);
    const coordinate = mandala.coordinate;
    if (!coordinate || coordinate.version !== 1 || !Array.isArray(coordinate.path) || coordinate.path.length > INSPECT_LIMITS.coordinateDepth || coordinate.path.some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error("Invalid coordinate");
    const root = domain(coordinate.root);
    if (!nodeIds.has(centre) || !nodeIds.has(root)) throw new Error("Unknown mandala centre or root");
    const path = [...coordinate.path];
    if (parent && (root !== parent.root || path.length <= parent.path.length || parent.path.some((n, i) => n !== path[i]))) throw new Error("Invalid recursive coordinate ancestry");
    const key = JSON.stringify([root, path]);
    if (coordinates.has(key)) throw new Error("Duplicate mandala coordinate");
    coordinates.add(key);
    const canonical = { ...coordinate, root, path };
    return { ...mandala, centre, coordinate: canonical, children: mandala.children.map(child => walk(child, depth + 1, canonical)) };
  };
  return { ...constellation, nodes, edges, mandalas: constellation.mandalas.map(mandala => walk(mandala, 0)) };
}

export function inspect(constellation: Constellation): string {
  constellation = validateConstellation(constellation);
  const lines = [`Constellation ${constellation.id}`, "Relationships below are declarations, not operational verification."];
  const walk = (mandala: Mandala, depth: number): void => {
    lines.push(`${"  ".repeat(depth)}Mandala ${mandala.id}: ${mandala.centre} [${mandala.coordinate.root}:${mandala.coordinate.path.join("/")}]`);
    for (const child of mandala.children) walk(child, depth + 1);
  };
  for (const mandala of constellation.mandalas) walk(mandala, 0);
  for (const edge of constellation.edges) lines.push(`${edge.from} --${edge.type}--> ${edge.to} (declared by ${edge.attributedTo})`);
  return lines.join("\n");
}
