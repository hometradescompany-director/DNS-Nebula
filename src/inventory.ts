export interface DnsRecord {
  name: string;
  type: "TXT";
  ttl: number;
  value: string[];
}

export interface Inventory {
  list(zone: string): Promise<readonly DnsRecord[]>;
}

export interface Change {
  action: "add" | "remove";
  record: DnsRecord;
}

function canonical(record: DnsRecord): string {
  if (!Number.isInteger(record.ttl) || record.ttl < 0 || record.ttl > 2147483647 ||
      record.type !== "TXT" || !record.name || !record.value.length ||
      record.value.some(chunk => Buffer.byteLength(chunk) > 255)) {
    throw new Error("Invalid inventory record");
  }
  return JSON.stringify([record.name.toLowerCase(), record.type, record.ttl, record.value]);
}

export function plan(current: readonly DnsRecord[], desired: readonly DnsRecord[]): { changes: Change[]; rollback: Change[] } {
  const toMap = (records: readonly DnsRecord[]): Map<string, DnsRecord> => {
    const map = new Map<string, DnsRecord>();
    for (const record of records) {
      const key = canonical(record);
      if (map.has(key)) throw new Error("Duplicate inventory record");
      map.set(key, { name: record.name.toLowerCase(), type: record.type, ttl: record.ttl, value: [...record.value] });
    }
    return map;
  };
  const before = toMap(current);
  const after = toMap(desired);
  const changes: Change[] = [
    ...[...before.keys()].filter(key => !after.has(key)).sort().map(key => ({ action: "remove" as const, record: before.get(key)! })),
    ...[...after.keys()].filter(key => !before.has(key)).sort().map(key => ({ action: "add" as const, record: after.get(key)! }))
  ];
  const rollback: Change[] = changes.slice().reverse().map(change => ({
    action: change.action === "add" ? "remove" : "add",
    record: { ...change.record, value: [...change.record.value] }
  }));
  return { changes, rollback };
}
