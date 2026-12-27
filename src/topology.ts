import { active, type Constellation, type Edge, type Mandala } from "./model.js";

export function reciprocal(edge: Edge, edges: readonly Edge[], at: Date): boolean {
  return active(edge, at) && edges.some(other =>
    other.id !== edge.id && other.from === edge.to && other.to === edge.from &&
    other.type === edge.type && active(other, at)
  );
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
  const sorted = edges.filter(edge => active(edge, at)).slice().sort((a, b) =>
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

export function inspect(constellation: Constellation): string {
  const lines = [`Constellation ${constellation.id}`, "Relationships below are declarations, not operational verification."];
  const walk = (mandala: Mandala, depth: number): void => {
    lines.push(`${"  ".repeat(depth)}Mandala ${mandala.id}: ${mandala.centre} [${mandala.coordinate.root}:${mandala.coordinate.path.join("/")}]`);
    for (const child of mandala.children) walk(child, depth + 1);
  };
  for (const mandala of constellation.mandalas) walk(mandala, 0);
  for (const edge of constellation.edges) lines.push(`${edge.from} --${edge.type}--> ${edge.to} (declared by ${edge.attributedTo})`);
  return lines.join("\n");
}
