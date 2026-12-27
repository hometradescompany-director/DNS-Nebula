export type EvidenceLevel = "declared" | "observed" | "resolution" | "identity" | "authorized";

export interface Node {
  version: 1;
  id: string;
}

export interface Edge {
  version: 1;
  id: string;
  from: string;
  to: string;
  type: string;
  attributedTo: string;
  expiresAt?: string;
  revokedAt?: string;
}

export interface Coordinate {
  version: 1;
  root: string;
  path: number[];
}

export interface Mandala {
  version: 1;
  id: string;
  centre: string;
  coordinate: Coordinate;
  children: Mandala[];
}

export interface Constellation {
  version: 1;
  id: string;
  nodes: Node[];
  edges: Edge[];
  mandalas: Mandala[];
}

/** A receipt is a claim, not proof of identity or authorization. */
export interface WitnessReceipt {
  version: 1;
  id: string;
  subject: string;
  level: EvidenceLevel;
  issuer: string;
  observedAt: string;
  expiresAt?: string;
  revokedAt?: string;
  evidence?: string;
}

export function active(
  item: { expiresAt?: string; revokedAt?: string },
  at: Date
): boolean {
  const now = at.getTime();
  if (!Number.isFinite(now)) throw new Error("Invalid evaluation time");
  const expires = item.expiresAt === undefined ? Infinity : Date.parse(item.expiresAt);
  const revoked = item.revokedAt === undefined ? Infinity : Date.parse(item.revokedAt);
  return !Number.isNaN(expires) && !Number.isNaN(revoked) && now < expires && now < revoked;
}
