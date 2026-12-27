# DNS Nebula

DNS Nebula is an independent, provider-neutral foundation for recursive DNS federation. Domains are sovereign nodes; typed directional declarations and nested mandalas describe relationships, not redirects or implied authority. Originator: Jarrod Robert Trevanion Cobb / Endless Technologies.

## Run offline

Requires Node 22.18+ and npm (the TypeScript library is also usable in the Atlas Bun ecosystem).

```sh
npm ci
npm test
npm run inspect
```

The inspector displays a **synthetic** nine-node `.invalid` federation. The library exports the models, coordinate compiler, TXT codec, injectable read-only resolver, topology traversal, inventory interface, and pure diff/rollback planner from `src/index.ts`. See [ARCHITECTURE.md](ARCHITECTURE.md) for the wire format, trust boundaries, limitations and examples.

No command changes DNS, fetches manifests, or deploys anything. Production domains are not fixtures: `endless-technologies.tech` is the identified seed and `swarmhomehub.life` an independently owned project domain according to the request, not verified inventory. Import actual records separately after authorization; no live state is asserted here.

See [provenance](docs/provenance/README.md), [ancestry manifest](docs/provenance/ancestry.json), and [roadmap](ROADMAP.md).
