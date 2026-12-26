import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export function createDatabase(dbPath: string): Database.Database {
  if (dbPath !== ':memory:' && dbPath !== '') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);

  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS library_entries (
      source_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      title TEXT NOT NULL,
      cover_url TEXT,
      content_type TEXT NOT NULL,
      status TEXT NOT NULL,
      added_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (source_id, series_id)
    );

    CREATE INDEX IF NOT EXISTS idx_library_entries_status
      ON library_entries (status);

    CREATE TABLE IF NOT EXISTS reading_progress (
      source_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      series_title TEXT NOT NULL,
      cover_url TEXT,
      content_type TEXT NOT NULL,
      chapter_id TEXT NOT NULL,
      chapter_number TEXT,
      page_index INTEGER NOT NULL,
      scroll_ratio REAL NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (source_id, series_id)
    );

    CREATE INDEX IF NOT EXISTS idx_reading_progress_updated_at
      ON reading_progress (updated_at DESC);

    CREATE TABLE IF NOT EXISTS read_chapters (
      source_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      chapter_id TEXT NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (source_id, series_id, chapter_id)
    );

    CREATE TABLE IF NOT EXISTS reader_preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      reading_mode TEXT NOT NULL,
      direction TEXT NOT NULL,
      fit_mode TEXT NOT NULL,
      max_width_px INTEGER NOT NULL,
      preferred_language TEXT NOT NULL,
      content_ratings TEXT NOT NULL,
      reader_background TEXT NOT NULL DEFAULT 'default'
    );
  `);

  const prefColumns = db
    .prepare(`PRAGMA table_info(reader_preferences)`)
    .all() as Array<{ name: string }>;
  if (!prefColumns.some((col) => col.name === 'reader_background')) {
    db.exec(
      `ALTER TABLE reader_preferences ADD COLUMN reader_background TEXT NOT NULL DEFAULT 'default'`,
    );
  }

  return db;
}
