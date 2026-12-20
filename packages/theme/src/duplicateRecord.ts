type DuplicateDatabase = { records: any };
type DuplicateableRecord = {
  id?: string;
  collectionId: string;
  data: Record<string, unknown>;
};

export async function duplicateRecord(db: DuplicateDatabase, record: DuplicateableRecord, updates: Record<string, unknown> = {}): Promise<string> {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const id = `rec-${suffix}`;
  const now = Date.now();
  await db.records.add({
    id,
    collectionId: record.collectionId,
    data: { ...JSON.parse(JSON.stringify(record.data)), ...updates },
    createdAt: now,
    updatedAt: now
  });
  return id;
}
