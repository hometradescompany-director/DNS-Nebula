# Architecture

## Boundaries

A node is independently identified; directed edges have a type, identifier and claimed attribution, with optional expiry and revocation. Multiple constellations may contain the same node. Mandala coordinates retain a root and a path; nested mandalas are projections and do not delegate control. There is no permanent central authority and no mandatory application database. DNS observations are not authentication, authorization, ownership, or proof of trust. Receipts are claims, not authority. There is deliberately no function that promotes an observation or reciprocal declaration to identity or access.

`schemas/v1/federation.schema.json` defines the v1 constellation and `$defs` for each of node, edge, coordinate, mandala and Witness receipt; `schemas/v1/discovery.schema.json` describes TXT payloads. Types and schemas are a data contract, not cryptographic verification. Validate untrusted imported documents with a JSON Schema 2020-12 validator and domain-specific rules before using them; the library does not yet validate whole constellations or authenticate receipts.

## Discovery

`_nebula.<domain>` holds independent TXT resource records. Each record concatenates its TXT character-strings into a UTF-8 JSON object with `version: 1` and a `type`: `node`, `edge`, `delegation`, or `manifest`. The codec emits ASCII JSON split into at most 255-byte strings and enforces the DNS RDATA limit. Domain names are IDNA-converted and checked against label and wire limits; invalid names are rejected. The supplied resolver performs TXT lookups only; injected resolvers can work offline. A malformed record rejects the lookup rather than being silently accepted.

An edge record declares `id`, `from`, `to`, `relation`, and `attributedTo`, optionally `expiresAt` and `revokedAt`. A delegation names another domain but is only an explicit claim: it is not automatically followed or trusted. A manifest record provides an HTTPS URL and lowercase SHA-256 digest. `verifyManifest` verifies bytes supplied by the caller; it does not fetch URLs. A digest commits to exact bytes, not identity or authorization. Retrieval, size limits, redirect policy, SSRF protections and signature verification must be designed before adding network fetching.

## Topology and plans

`reciprocal` finds a matching, unexpired, unrevoked reverse declaration of the same type; it does not establish independent control of either endpoint. `traverse` follows active directed edges with explicit depth and node limits and reports cycles in the traversed subgraph and truncation. Times are supplied by the caller for reproducibility. Invalid expiry or revocation timestamps fail closed. No result implies operational status.

Coordinates are logical paths, not DNS records. For example, 100 choices at each of three levels describe 1,000,000 positions in a manifest without publishing a million DNS records. `coordinateLabel` encodes a single path in base 36 and rejects labels over 63 bytes; use a content-addressed manifest for longer paths. Root and path together form the coordinate; a label alone is not globally unique.

The read-only `Inventory.list` interface is provider-neutral. `plan(current, desired)` returns deterministic TXT additions/removals and their reversed inverse, never applying them. Its scope is the caller-supplied snapshot: it does not check provider state, zone ownership, concurrent edits, TTL policy, DNSSEC, or RRset-specific provider semantics. Review and re-inventory are necessary before any separate authorized application.

## Standing and limitations

The receipt levels `declared`, `observed`, `resolution`, `identity`, and `authorized` are distinct labels, not a ladder or a verifier. No live verification, identity verifier, authorization engine, signature format, witness-chain verification, manifest downloader, concrete provider adapter or production importer is supplied. Inspecting untrusted nested data and very large graphs requires additional resource bounds. The inspector currently exposes the synthetic fixture via CLI; the library renderer accepts a constellation. These are development foundations, not a production DNS deployment or evidence that upstream systems interoperate.
