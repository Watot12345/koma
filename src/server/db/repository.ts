import type Database from 'better-sqlite3';
import {
  DEFAULT_READER_PREFERENCES,
  type ContentRating,
  type ContentType,
  type FitMode,
  type LibraryEntry,
  type LibraryStatus,
  type ReadChapter,
  type ReaderBackground,
  type ReaderPreferences,
  type ReadingDirection,
  type ReadingMode,
  type ReadingProgress,
} from '../../shared/types';

interface LibraryRow {
  source_id: string;
  series_id: string;
  title: string;
  cover_url: string | null;
  content_type: ContentType;
  status: LibraryStatus;
  added_at: string;
  updated_at: string;
}

interface ProgressRow {
  source_id: string;
  series_id: string;
  series_title: string;
  cover_url: string | null;
  content_type: ContentType;
  chapter_id: string;
  chapter_number: string | null;
  page_index: number;
  scroll_ratio: number;
  updated_at: string;
}

interface ReadChapterRow {
  source_id: string;
  series_id: string;
  chapter_id: string;
  read_at: string;
}

interface PreferencesRow {
  id: number;
  reading_mode: ReadingMode;
  direction: ReadingDirection;
  fit_mode: FitMode;
  max_width_px: number;
  preferred_language: string;
  content_ratings: string;
  reader_background: ReaderBackground;
}

function mapLibraryRow(row: LibraryRow): LibraryEntry {
  return {
    sourceId: row.source_id,
    seriesId: row.series_id,
    title: row.title,
    coverUrl: row.cover_url,
    contentType: row.content_type,
    status: row.status,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
  };
}

function mapProgressRow(row: ProgressRow): ReadingProgress {
  return {
    sourceId: row.source_id,
    seriesId: row.series_id,
    seriesTitle: row.series_title,
    coverUrl: row.cover_url,
    contentType: row.content_type,
    chapterId: row.chapter_id,
    chapterNumber: row.chapter_number,
    pageIndex: row.page_index,
    scrollRatio: row.scroll_ratio,
    updatedAt: row.updated_at,
  };
}

function mapReadChapterRow(row: ReadChapterRow): ReadChapter {
  return {
    sourceId: row.source_id,
    seriesId: row.series_id,
    chapterId: row.chapter_id,
    readAt: row.read_at,
  };
}

function mapPreferencesRow(row: PreferencesRow): ReaderPreferences {
  return {
    readingMode: row.reading_mode,
    direction: row.direction,
    fitMode: row.fit_mode,
    maxWidthPx: row.max_width_px,
    preferredLanguage: row.preferred_language,
    contentRatings: JSON.parse(row.content_ratings) as ContentRating[],
    readerBackground: row.reader_background ?? 'default',
  };
}

export class LibraryRepository {
  constructor(private readonly db: Database.Database) {}

  listLibrary(status?: LibraryStatus): LibraryEntry[] {
    if (status) {
      const rows = this.db
        .prepare(
          `SELECT source_id, series_id, title, cover_url, content_type, status, added_at, updated_at
           FROM library_entries
           WHERE status = ?
           ORDER BY updated_at DESC, rowid DESC`,
        )
        .all(status) as LibraryRow[];
      return rows.map(mapLibraryRow);
    }

    const rows = this.db
      .prepare(
        `SELECT source_id, series_id, title, cover_url, content_type, status, added_at, updated_at
         FROM library_entries
         ORDER BY updated_at DESC, rowid DESC`,
      )
      .all() as LibraryRow[];
    return rows.map(mapLibraryRow);
  }

  upsertLibraryEntry(
    input: Omit<LibraryEntry, 'addedAt' | 'updatedAt'>,
  ): LibraryEntry {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `INSERT INTO library_entries (
           source_id, series_id, title, cover_url, content_type, status, added_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (source_id, series_id) DO UPDATE SET
           title = excluded.title,
           cover_url = excluded.cover_url,
           content_type = excluded.content_type,
           status = excluded.status,
           updated_at = excluded.updated_at
         RETURNING source_id, series_id, title, cover_url, content_type, status, added_at, updated_at`,
      )
      .get(
        input.sourceId,
        input.seriesId,
        input.title,
        input.coverUrl,
        input.contentType,
        input.status,
        now,
        now,
      ) as LibraryRow;

    return mapLibraryRow(row);
  }

  updateLibraryStatus(
    sourceId: string,
    seriesId: string,
    status: LibraryStatus,
  ): LibraryEntry | null {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `UPDATE library_entries
         SET status = ?, updated_at = ?
         WHERE source_id = ? AND series_id = ?
         RETURNING source_id, series_id, title, cover_url, content_type, status, added_at, updated_at`,
      )
      .get(status, now, sourceId, seriesId) as LibraryRow | undefined;

    return row ? mapLibraryRow(row) : null;
  }

  removeLibraryEntry(sourceId: string, seriesId: string): boolean {
    const result = this.db
      .prepare(
        `DELETE FROM library_entries
         WHERE source_id = ? AND series_id = ?`,
      )
      .run(sourceId, seriesId);

    return result.changes > 0;
  }

  listProgress(limit?: number): ReadingProgress[] {
    if (limit !== undefined) {
      const rows = this.db
        .prepare(
          `SELECT source_id, series_id, series_title, cover_url, content_type,
                  chapter_id, chapter_number, page_index, scroll_ratio, updated_at
           FROM reading_progress
           ORDER BY updated_at DESC, rowid DESC
           LIMIT ?`,
        )
        .all(limit) as ProgressRow[];
      return rows.map(mapProgressRow);
    }

    const rows = this.db
      .prepare(
        `SELECT source_id, series_id, series_title, cover_url, content_type,
                chapter_id, chapter_number, page_index, scroll_ratio, updated_at
         FROM reading_progress
         ORDER BY updated_at DESC, rowid DESC`,
      )
      .all() as ProgressRow[];
    return rows.map(mapProgressRow);
  }

  getProgress(sourceId: string, seriesId: string): ReadingProgress | null {
    const row = this.db
      .prepare(
        `SELECT source_id, series_id, series_title, cover_url, content_type,
                chapter_id, chapter_number, page_index, scroll_ratio, updated_at
         FROM reading_progress
         WHERE source_id = ? AND series_id = ?`,
      )
      .get(sourceId, seriesId) as ProgressRow | undefined;

    return row ? mapProgressRow(row) : null;
  }

  upsertProgress(input: Omit<ReadingProgress, 'updatedAt'>): ReadingProgress {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `INSERT INTO reading_progress (
           source_id, series_id, series_title, cover_url, content_type,
           chapter_id, chapter_number, page_index, scroll_ratio, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (source_id, series_id) DO UPDATE SET
           series_title = excluded.series_title,
           cover_url = excluded.cover_url,
           content_type = excluded.content_type,
           chapter_id = excluded.chapter_id,
           chapter_number = excluded.chapter_number,
           page_index = excluded.page_index,
           scroll_ratio = excluded.scroll_ratio,
           updated_at = excluded.updated_at
         RETURNING source_id, series_id, series_title, cover_url, content_type,
                   chapter_id, chapter_number, page_index, scroll_ratio, updated_at`,
      )
      .get(
        input.sourceId,
        input.seriesId,
        input.seriesTitle,
        input.coverUrl,
        input.contentType,
        input.chapterId,
        input.chapterNumber,
        input.pageIndex,
        input.scrollRatio,
        now,
      ) as ProgressRow;

    return mapProgressRow(row);
  }

  listReadChapters(sourceId: string, seriesId: string): ReadChapter[] {
    const rows = this.db
      .prepare(
        `SELECT source_id, series_id, chapter_id, read_at
         FROM read_chapters
         WHERE source_id = ? AND series_id = ?
         ORDER BY read_at ASC, rowid ASC`,
      )
      .all(sourceId, seriesId) as ReadChapterRow[];

    return rows.map(mapReadChapterRow);
  }

  markChapterRead(
    sourceId: string,
    seriesId: string,
    chapterId: string,
  ): ReadChapter {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `INSERT INTO read_chapters (source_id, series_id, chapter_id, read_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (source_id, series_id, chapter_id) DO UPDATE SET
           read_at = excluded.read_at
         RETURNING source_id, series_id, chapter_id, read_at`,
      )
      .get(sourceId, seriesId, chapterId, now) as ReadChapterRow;

    return mapReadChapterRow(row);
  }

  unmarkChapterRead(
    sourceId: string,
    seriesId: string,
    chapterId: string,
  ): boolean {
    const result = this.db
      .prepare(
        `DELETE FROM read_chapters
         WHERE source_id = ? AND series_id = ? AND chapter_id = ?`,
      )
      .run(sourceId, seriesId, chapterId);

    return result.changes > 0;
  }

  getPreferences(): ReaderPreferences {
    const row = this.db
      .prepare(
        `SELECT id, reading_mode, direction, fit_mode, max_width_px,
                preferred_language, content_ratings, reader_background
         FROM reader_preferences
         WHERE id = 1`,
      )
      .get() as PreferencesRow | undefined;

    if (!row) {
      return {
        ...DEFAULT_READER_PREFERENCES,
        contentRatings: [...DEFAULT_READER_PREFERENCES.contentRatings],
      };
    }

    return mapPreferencesRow(row);
  }

  savePreferences(prefs: ReaderPreferences): ReaderPreferences {
    const row = this.db
      .prepare(
        `INSERT INTO reader_preferences (
           id, reading_mode, direction, fit_mode, max_width_px,
           preferred_language, content_ratings, reader_background
         ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           reading_mode = excluded.reading_mode,
           direction = excluded.direction,
           fit_mode = excluded.fit_mode,
           max_width_px = excluded.max_width_px,
           preferred_language = excluded.preferred_language,
           content_ratings = excluded.content_ratings,
           reader_background = excluded.reader_background
         RETURNING id, reading_mode, direction, fit_mode, max_width_px,
                   preferred_language, content_ratings, reader_background`,
      )
      .get(
        prefs.readingMode,
        prefs.direction,
        prefs.fitMode,
        prefs.maxWidthPx,
        prefs.preferredLanguage,
        JSON.stringify(prefs.contentRatings),
        prefs.readerBackground,
      ) as PreferencesRow;

    return mapPreferencesRow(row);
  }
}
