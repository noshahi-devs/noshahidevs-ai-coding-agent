export function assertReadOnlySql(sql: string): void {
  const forbidden = /\b(DROP|DELETE|UPDATE|INSERT|ALTER|TRUNCATE|CREATE|MERGE|EXEC|EXECUTE)\b/i;
  if (forbidden.test(sql)) {
    throw new Error("Read-only database guard rejected a write or schema-changing SQL statement.");
  }
  if (!/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) {
    throw new Error("Only read-only SELECT, WITH, or PRAGMA database statements are allowed.");
  }
}

export function formatSchemaSummary(payload: unknown): string {
  if (!Array.isArray(payload) && typeof payload !== "object") {
    throw new Error("Database schema response must be an object or table array.");
  }
  return JSON.stringify(payload, null, 2).slice(0, 12000);
}

export async function inspectSqliteSchema(databasePath: string): Promise<unknown> {
  const { default: Database } = await import("better-sqlite3");
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    const tables = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).all() as Array<{ name: string }>;
    return tables.map((table) => {
      assertReadOnlySql(`PRAGMA table_info(${JSON.stringify(table.name)})`);
      const columns = database.prepare(`PRAGMA table_info(${JSON.stringify(table.name)})`).all();
      const foreignKeys = database.prepare(`PRAGMA foreign_key_list(${JSON.stringify(table.name)})`).all();
      return { table: table.name, columns, foreignKeys };
    });
  } finally {
    database.close();
  }
}
