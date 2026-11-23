import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { applySchemaMigrations } from "./migrations.js";

let db: Database.Database | null = null;

export function getDb(filepath: string): Database.Database {
  if (db !== null) {
    return db;
  }
  if (filepath !== ":memory:") mkdirSync(dirname(filepath), { recursive: true });
  db = new Database(filepath);
  db.pragma("journal_mode=WAL");
  db.pragma("foreign_keys=ON");
  applySchemaMigrations(db);
  return db;
}

export function getInMemoryDb(): Database.Database {
  const mem = new Database(":memory:");
  mem.pragma("foreign_keys=ON");
  applySchemaMigrations(mem);
  return mem;
}

export function closeDb(): void {
  if (db !== null) {
    db.close();
    db = null;
  }
}
