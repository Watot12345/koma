import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../../../src/server/db/database';
import { LibraryRepository } from '../../../src/server/db/repository';
import {
  DEFAULT_READER_PREFERENCES,
  type ReaderPreferences,
} from '../../../src/shared/types';

describe('LibraryRepository', () => {
  let db: Database.Database;
  let repo: LibraryRepository;

  beforeEach(() => {
    db = createDatabase(':memory:');
    repo = new LibraryRepository(db);
  });

  afterEach(() => {
    vi.useRealTimers();
    db.close();
  });

  it('starts with empty library, progress, and read chapters (no seed data)', () => {
    expect(repo.listLibrary()).toEqual([]);
    expect(repo.listProgress()).toEqual([]);
    expect(repo.listReadChapters('mangadex', 'any-series')).toEqual([]);
    expect(repo.getPreferences()).toEqual(DEFAULT_READER_PREFERENCES);

    const prefRowCount = db
      .prepare('SELECT COUNT(*) as count FROM reader_preferences')
      .get() as { count: number };
    expect(prefRowCount.count).toBe(0);
  });

  it('upserts, filters by status, updates status, and removes library entries', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'));

    const solo = repo.upsertLibraryEntry({
      sourceId: 'mangadex',
      seriesId: 'series-1',
      title: 'Solo Leveling',
      coverUrl: 'https://example.com/solo.jpg',
      contentType: 'manhwa',
      status: 'reading',
    });

    expect(solo).toEqual({
      sourceId: 'mangadex',
      seriesId: 'series-1',
      title: 'Solo Leveling',
      coverUrl: 'https://example.com/solo.jpg',
      contentType: 'manhwa',
      status: 'reading',
      addedAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    });

    vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'));
    repo.upsertLibraryEntry({
      sourceId: 'mangadex',
      seriesId: 'series-2',
      title: 'Berserk',
      coverUrl: null,
      contentType: 'manga',
      status: 'plan_to_read',
    });

    // Upsert existing (sourceId, seriesId) updates metadata & updatedAt while keeping addedAt
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
    const updatedSolo = repo.upsertLibraryEntry({
      sourceId: 'mangadex',
      seriesId: 'series-1',
      title: 'Solo Leveling (Updated)',
      coverUrl: 'https://example.com/solo-v2.jpg',
      contentType: 'manhwa',
      status: 'reading',
    });

    expect(updatedSolo.addedAt).toBe('2026-01-01T10:00:00.000Z');
    expect(updatedSolo.updatedAt).toBe('2026-01-01T12:00:00.000Z');
    expect(updatedSolo.title).toBe('Solo Leveling (Updated)');
    expect(repo.listLibrary()).toHaveLength(2);

    // Filter by status
    expect(repo.listLibrary('reading').map((e) => e.seriesId)).toEqual(['series-1']);
    expect(repo.listLibrary('plan_to_read').map((e) => e.seriesId)).toEqual(['series-2']);
    expect(repo.listLibrary('completed')).toEqual([]);

    // Update status
    vi.setSystemTime(new Date('2026-01-01T13:00:00.000Z'));
    const completed = repo.updateLibraryStatus('mangadex', 'series-1', 'completed');
    expect(completed?.status).toBe('completed');
    expect(completed?.updatedAt).toBe('2026-01-01T13:00:00.000Z');
    expect(repo.listLibrary('completed')).toHaveLength(1);
    expect(repo.updateLibraryStatus('mangadex', 'missing', 'dropped')).toBeNull();

    // Remove entry
    expect(repo.removeLibraryEntry('mangadex', 'series-1')).toBe(true);
    expect(repo.removeLibraryEntry('mangadex', 'series-1')).toBe(false);
    expect(repo.listLibrary().map((e) => e.seriesId)).toEqual(['series-2']);
  });

  it('stores and orders reading progress by updatedAt DESC including non-library series metadata', () => {
    vi.useFakeTimers();

    expect(repo.getProgress('mangadex', 'non-library-1')).toBeNull();

    vi.setSystemTime(new Date('2026-02-01T08:00:00.000Z'));
    const first = repo.upsertProgress({
      sourceId: 'mangadex',
      seriesId: 'non-library-1',
      seriesTitle: 'Tower of God',
      coverUrl: 'https://example.com/tog.jpg',
      contentType: 'manhwa',
      chapterId: 'ch-10',
      chapterNumber: '10',
      pageIndex: 4,
      scrollRatio: 0.42,
    });

    expect(first).toEqual({
      sourceId: 'mangadex',
      seriesId: 'non-library-1',
      seriesTitle: 'Tower of God',
      coverUrl: 'https://example.com/tog.jpg',
      contentType: 'manhwa',
      chapterId: 'ch-10',
      chapterNumber: '10',
      pageIndex: 4,
      scrollRatio: 0.42,
      updatedAt: '2026-02-01T08:00:00.000Z',
    });

    vi.setSystemTime(new Date('2026-02-01T09:00:00.000Z'));
    repo.upsertProgress({
      sourceId: 'mangadex',
      seriesId: 'non-library-2',
      seriesTitle: 'Vagabond',
      coverUrl: null,
      contentType: 'manga',
      chapterId: 'ch-1',
      chapterNumber: null,
      pageIndex: 12,
      scrollRatio: 0.0,
    });

    expect(repo.listProgress().map((p) => p.seriesId)).toEqual([
      'non-library-2',
      'non-library-1',
    ]);
    expect(repo.listProgress(1).map((p) => p.seriesId)).toEqual(['non-library-2']);

    // Updating the older series moves it to the top
    vi.setSystemTime(new Date('2026-02-01T10:00:00.000Z'));
    const updated = repo.upsertProgress({
      sourceId: 'mangadex',
      seriesId: 'non-library-1',
      seriesTitle: 'Tower of God',
      coverUrl: 'https://example.com/tog.jpg',
      contentType: 'manhwa',
      chapterId: 'ch-11',
      chapterNumber: '11',
      pageIndex: 7,
      scrollRatio: 0.85,
    });

    expect(repo.getProgress('mangadex', 'non-library-1')).toEqual(updated);
    expect(repo.listProgress().map((p) => p.seriesId)).toEqual([
      'non-library-1',
      'non-library-2',
    ]);
  });

  it('tracks individual read chapters independently and supports unmark', () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date('2026-03-01T10:00:00.000Z'));
    const ch5 = repo.markChapterRead('mangadex', 'series-1', 'ch-5');
    expect(ch5).toEqual({
      sourceId: 'mangadex',
      seriesId: 'series-1',
      chapterId: 'ch-5',
      readAt: '2026-03-01T10:00:00.000Z',
    });

    vi.setSystemTime(new Date('2026-03-01T10:05:00.000Z'));
    repo.markChapterRead('mangadex', 'series-1', 'ch-2');

    // Separate series should not leak into series-1
    repo.markChapterRead('mangadex', 'series-2', 'ch-1');

    const readList = repo.listReadChapters('mangadex', 'series-1');
    expect(readList.map((c) => c.chapterId)).toEqual(['ch-5', 'ch-2']);

    expect(repo.unmarkChapterRead('mangadex', 'series-1', 'ch-5')).toBe(true);
    expect(repo.unmarkChapterRead('mangadex', 'series-1', 'ch-5')).toBe(false);

    const remaining = repo.listReadChapters('mangadex', 'series-1');
    expect(remaining.map((c) => c.chapterId)).toEqual(['ch-2']);
  });

  it('persists and retrieves reader preferences', () => {
    const custom: ReaderPreferences = {
      readingMode: 'double-page',
      direction: 'rtl',
      fitMode: 'height',
      maxWidthPx: 1200,
      preferredLanguage: 'ja',
      contentRatings: ['safe', 'suggestive', 'erotica'],
      readerBackground: 'oled',
    };

    const saved = repo.savePreferences(custom);
    expect(saved).toEqual(custom);
    expect(repo.getPreferences()).toEqual(custom);

    // Overwriting updates the singleton row rather than duplicating
    const updated: ReaderPreferences = {
      ...custom,
      readingMode: 'long-strip',
      contentRatings: ['safe'],
      readerBackground: 'sepia',
    };
    repo.savePreferences(updated);
    expect(repo.getPreferences()).toEqual(updated);
  });

  it('migrates an existing reader_preferences table lacking reader_background', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const Database = (await import('better-sqlite3')).default;

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'koma-migrate-'));
    const tmpDbPath = path.join(tmpDir, 'legacy.db');
    try {
      const legacyDb = new Database(tmpDbPath);
      legacyDb.exec(`
        CREATE TABLE reader_preferences (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          reading_mode TEXT NOT NULL,
          direction TEXT NOT NULL,
          fit_mode TEXT NOT NULL,
          max_width_px INTEGER NOT NULL,
          preferred_language TEXT NOT NULL,
          content_ratings TEXT NOT NULL
        );
        INSERT INTO reader_preferences VALUES (1, 'long-strip', 'ltr', 'width', 900, 'en', '["safe"]');
      `);
      legacyDb.close();

      const migratedDb = createDatabase(tmpDbPath);
      const migratedRepo = new LibraryRepository(migratedDb);
      expect(migratedRepo.getPreferences()).toEqual({
        readingMode: 'long-strip',
        direction: 'ltr',
        fitMode: 'width',
        maxWidthPx: 900,
        preferredLanguage: 'en',
        contentRatings: ['safe'],
        readerBackground: 'default',
      });
      migratedDb.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
