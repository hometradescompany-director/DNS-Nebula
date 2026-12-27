import type { Constellation, Edge, Node } from "./model.js";

/** Reserved .invalid names are synthetic and never imply ownership or deployment. */
export function syntheticFederation(): Constellation {
  const nodes: Node[] = Array.from({ length: 9 }, (_, i) => ({ version: 1, id: `node${i + 1}.invalid` }));
  const edges: Edge[] = nodes.flatMap(from => nodes.filter(to => to.id !== from.id).map(to => ({
    version: 1 as const,
    id: `${from.id}->${to.id}`,
    from: from.id,
    to: to.id,
    type: "peer",
    attributedTo: from.id
  })));
  return {
    version: 1, id: "synthetic-nine", nodes, edges,
    mandalas: [{
      version: 1, id: "outer", centre: nodes[0].id,
      coordinate: { version: 1, root: nodes[0].id, path: [] },
      children: [{
        version: 1, id: "inner", centre: nodes[1].id,
        coordinate: { version: 1, root: nodes[0].id, path: [1] }, children: []
      }]
    }]
  };
}
