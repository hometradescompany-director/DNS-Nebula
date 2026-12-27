import { createHash } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { domainToASCII } from "node:url";
import type { Coordinate } from "./model.js";

export function domain(input: string): string {
  if (!input || input.endsWith(".") || /[\s/@\\:#?%]/u.test(input)) throw new Error("Invalid domain");
  const ascii = domainToASCII(input).toLowerCase();
  const labels = ascii.split(".");
  if (!ascii || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label))) {
    throw new Error("Invalid DNS label");
  }
  if (Buffer.byteLength(ascii) + 2 > 255) throw new Error("DNS name exceeds wire limit");
  return ascii;
}

export function discoveryName(input: string): string {
  const name = `_nebula.${domain(input)}`;
  if (Buffer.byteLength(name) + 2 > 255) throw new Error("Discovery name exceeds wire limit");
  return name;
}

/** Coordinates are logical paths; compiling one never creates DNS records. */
export function coordinateLabel(coordinate: Coordinate): string {
  domain(coordinate.root);
  if (coordinate.version !== 1 || coordinate.path.some(n => !Number.isSafeInteger(n) || n < 0)) {
    throw new Error("Invalid coordinate");
  }
  const label = `c${coordinate.path.map(n => `-${n.toString(36)}`).join("")}`;
  if (label.length > 63) throw new Error("Coordinate requires an external manifest");
  return label;
}

export type DiscoveryRecord =
  | { version: 1; type: "node"; id: string }
  | { version: 1; type: "edge"; id: string; from: string; to: string; relation: string; attributedTo: string; expiresAt?: string; revokedAt?: string }
  | { version: 1; type: "delegation"; domain: string }
  | { version: 1; type: "manifest"; url: string; sha256: string };

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

export function validateRecord(value: unknown): DiscoveryRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid record");
  const r = value as Record<string, unknown>;
  if (r.version !== 1) throw new Error("Unsupported record version");
  let allowed: string[];
  if (r.type === "node" && nonempty(r.id)) {
    domain(r.id);
    allowed = ["version", "type", "id"];
  }
  else if (r.type === "edge" && nonempty(r.id) && nonempty(r.from) && nonempty(r.to) && nonempty(r.relation) && nonempty(r.attributedTo)) {
    domain(r.from); domain(r.to); domain(r.attributedTo);
    for (const field of ["expiresAt", "revokedAt"]) {
      if (r[field] !== undefined && (typeof r[field] !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(r[field]) || !Number.isFinite(Date.parse(r[field])))) throw new Error("Invalid record time");
    }
    allowed = ["version", "type", "id", "from", "to", "relation", "attributedTo", "expiresAt", "revokedAt"];
  } else if (r.type === "delegation" && nonempty(r.domain)) {
    domain(r.domain);
    allowed = ["version", "type", "domain"];
  }
  else if (r.type === "manifest" && nonempty(r.url) && typeof r.sha256 === "string" && /^[a-f0-9]{64}$/u.test(r.sha256)) {
    const url = new URL(r.url);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("Invalid manifest URL");
    allowed = ["version", "type", "url", "sha256"];
  } else throw new Error("Invalid discovery record");
  if (Object.keys(r).some(key => !allowed.includes(key))) throw new Error("Unknown discovery field");
  return value as DiscoveryRecord;
}

export function encodeTxt(record: DiscoveryRecord): string[] {
  validateRecord(record);
  const json = JSON.stringify(record).replace(/[^\x00-\x7e]/gu, c =>
    [...c].map(character => {
      const code = character.codePointAt(0)!;
      if (code <= 0xffff) return `\\u${code.toString(16).padStart(4, "0")}`;
      const offset = code - 0x10000;
      return `\\u${(0xd800 + (offset >> 10)).toString(16)}\\u${(0xdc00 + (offset & 1023)).toString(16)}`;
    }).join("")
  );
  const chunks = json.match(/.{1,255}/gsu) ?? [];
  if (Buffer.byteLength(json) + chunks.length > 65535) throw new Error("TXT record exceeds wire limit");
  return chunks;
}

export function decodeTxt(chunks: string[]): DiscoveryRecord {
  if (!chunks.length || chunks.some(chunk => Buffer.byteLength(chunk) > 255)) throw new Error("Invalid TXT chunks");
  if (chunks.reduce((total, chunk) => total + Buffer.byteLength(chunk) + 1, 0) > 65535) throw new Error("TXT record exceeds wire limit");
  return validateRecord(JSON.parse(chunks.join("")));
}

export function verifyManifest(bytes: Uint8Array, digest: string): boolean {
  if (!/^[a-f0-9]{64}$/u.test(digest)) throw new Error("Invalid SHA-256 digest");
  return createHash("sha256").update(bytes).digest("hex") === digest;
}

export interface TxtResolver {
  resolveTxt(name: string): Promise<string[][]>;
}

export const systemResolver: TxtResolver = { resolveTxt };

export async function discover(resolver: TxtResolver, name: string): Promise<DiscoveryRecord[]> {
  return (await resolver.resolveTxt(discoveryName(name))).map(decodeTxt);
}
