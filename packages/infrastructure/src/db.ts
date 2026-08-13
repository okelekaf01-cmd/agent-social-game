import Database from "better-sqlite3";
import { SCHEMA_SQL } from "./migrations.js";

let db: Database.Database | null = null;

export function getDb(filepath: string): Database.Database {
  if (db !== null) {
    return db;
  }
  db = new Database(filepath);
  db.pragma("journal_mode=WAL");
  db.pragma("foreign_keys=ON");
  db.exec(SCHEMA_SQL);
  return db;
}

export function getInMemoryDb(): Database.Database {
  const mem = new Database(":memory:");
  mem.pragma("foreign_keys=ON");
  mem.exec(SCHEMA_SQL);
  return mem;
}

export function closeDb(): void {
  if (db !== null) {
    db.close();
    db = null;
  }
}
