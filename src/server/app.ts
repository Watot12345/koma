import { Hono, type Context } from 'hono';
import type {
  ContentRating,
  ContentType,
  FitMode,
  LibraryStatus,
  ReaderBackground,
  ReaderPreferences,
  ReadingDirection,
  ReadingMode,
  SearchParams,
} from '../shared/types';
import type { LibraryRepository } from './db/repository';
import { createImageProxyHandler } from './proxy/imageProxy';
import {
  SourceNotFoundError,
  SourceRateLimitError,
  type GetChaptersOptions,
  type SourceRegistry,
} from './sources/types';

export interface CreateAppDeps {
  repository: LibraryRepository;
  registry: SourceRegistry;
  fetchFn?: typeof fetch;
}

const CONTENT_TYPES = new Set<ContentType>([
  'manga',
  'manhwa',
  'manhua',
  'unknown',
]);

const LIBRARY_STATUSES = new Set<LibraryStatus>([
  'reading',
  'plan_to_read',
  'completed',
  'on_hold',
  'dropped',
]);

const READING_MODES = new Set<ReadingMode>([
  'auto',
  'long-strip',
  'single-page',
  'double-page',
]);

const READING_DIRECTIONS = new Set<ReadingDirection>(['auto', 'ltr', 'rtl']);

const FIT_MODES = new Set<FitMode>(['width', 'height', 'original']);

const READER_BACKGROUNDS = new Set<ReaderBackground>([
  'default',
  'oled',
  'sepia',
]);

const CONTENT_RATINGS = new Set<ContentRating>([
  'safe',
  'suggestive',
  'erotica',
  'pornographic',
]);

const CHAPTER_ORDERS = new Set<'asc' | 'desc'>(['asc', 'desc']);

function isContentType(value: unknown): value is ContentType {
  return typeof value === 'string' && CONTENT_TYPES.has(value as ContentType);
}

function isLibraryStatus(value: unknown): value is LibraryStatus {
  return (
    typeof value === 'string' && LIBRARY_STATUSES.has(value as LibraryStatus)
  );
}

function isReadingMode(value: unknown): value is ReadingMode {
  return typeof value === 'string' && READING_MODES.has(value as ReadingMode);
}

function isReadingDirection(value: unknown): value is ReadingDirection {
  return (
    typeof value === 'string' &&
    READING_DIRECTIONS.has(value as ReadingDirection)
  );
}

function isFitMode(value: unknown): value is FitMode {
  return typeof value === 'string' && FIT_MODES.has(value as FitMode);
}

function isReaderBackground(value: unknown): value is ReaderBackground {
  return (
    typeof value === 'string' &&
    READER_BACKGROUNDS.has(value as ReaderBackground)
  );
}

function isContentRating(value: unknown): value is ContentRating {
  return (
    typeof value === 'string' && CONTENT_RATINGS.has(value as ContentRating)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === 'string';
}

function parseIntQuery(
  raw: string | undefined,
  min: number,
): { ok: true; value: number | undefined } | { ok: false } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: undefined };
  }
  if (!/^\d+$/.test(raw)) {
    return { ok: false };
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min) {
    return { ok: false };
  }
  return { ok: true, value };
}

function parseMultiQuery(c: Context, key: string): string[] {
  const rawValues = c.req.queries(key) ?? [];
  const result: string[] = [];
  for (const raw of rawValues) {
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (trimmed.length > 0) {
        result.push(trimmed);
      }
    }
  }
  return result;
}

async function parseJsonObject(
  c: Context,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await c.req.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function createApp(deps: CreateAppDeps): Hono {
  const { repository, registry, fetchFn } = deps;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof SourceRateLimitError) {
      if (err.retryAfterSec !== undefined) {
        c.header('Retry-After', String(err.retryAfterSec));
      }
      return c.json(
        {
          error: err.message,
          ...(err.retryAfterSec !== undefined
            ? { retryAfterSec: err.retryAfterSec }
            : {}),
        },
        429,
      );
    }

    if (err instanceof SourceNotFoundError) {
      return c.json({ error: err.message }, 404);
    }

    return c.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      500,
    );
  });

  // Sources & discovery
  app.get('/api/sources', (c) => {
    return c.json({ sources: registry.list() });
  });

  app.get('/api/sources/:sourceId/search', async (c) => {
    const adapter = registry.get(c.req.param('sourceId'));
    if (!adapter) {
      return c.json({ error: 'Source not found' }, 404);
    }

    const q = c.req.query('q')?.trim();
    const status = c.req.query('status')?.trim();
    const rawContentType = c.req.query('contentType');
    const offsetParsed = parseIntQuery(c.req.query('offset'), 0);
    const limitParsed = parseIntQuery(c.req.query('limit'), 1);

    if (!offsetParsed.ok) {
      return c.json({ error: 'Invalid offset parameter' }, 400);
    }
    if (!limitParsed.ok) {
      return c.json({ error: 'Invalid limit parameter' }, 400);
    }

    let contentType: ContentType | undefined;
    if (rawContentType !== undefined && rawContentType !== '') {
      if (!isContentType(rawContentType)) {
        return c.json({ error: 'Invalid contentType parameter' }, 400);
      }
      contentType = rawContentType;
    }

    const tags = parseMultiQuery(c, 'tags');
    const rawRatings = parseMultiQuery(c, 'contentRatings');
    const contentRatings: ContentRating[] = [];
    for (const rating of rawRatings) {
      if (!isContentRating(rating)) {
        return c.json({ error: `Invalid contentRating: ${rating}` }, 400);
      }
      contentRatings.push(rating);
    }

    const searchParams: SearchParams = {};
    if (q) {
      searchParams.q = q;
    }
    if (tags.length > 0) {
      searchParams.tags = tags;
    }
    if (status) {
      searchParams.status = status;
    }
    if (contentType) {
      searchParams.contentType = contentType;
    }
    if (contentRatings.length > 0) {
      searchParams.contentRatings = contentRatings;
    }
    if (offsetParsed.value !== undefined) {
      searchParams.offset = offsetParsed.value;
    }
    if (limitParsed.value !== undefined) {
      searchParams.limit = limitParsed.value;
    }

    const result = await adapter.search(searchParams);
    return c.json(result);
  });

  app.get('/api/sources/:sourceId/series/:seriesId', async (c) => {
    const adapter = registry.get(c.req.param('sourceId'));
    if (!adapter) {
      return c.json({ error: 'Source not found' }, 404);
    }

    const series = await adapter.getSeries(c.req.param('seriesId'));
    if (!series) {
      return c.json({ error: 'Series not found' }, 404);
    }

    return c.json(series);
  });

  app.get('/api/sources/:sourceId/series/:seriesId/chapters', async (c) => {
    const adapter = registry.get(c.req.param('sourceId'));
    if (!adapter) {
      return c.json({ error: 'Source not found' }, 404);
    }

    const lang = c.req.query('lang')?.trim();
    const rawOrder = c.req.query('order');
    const offsetParsed = parseIntQuery(c.req.query('offset'), 0);
    const limitParsed = parseIntQuery(c.req.query('limit'), 1);

    if (!offsetParsed.ok) {
      return c.json({ error: 'Invalid offset parameter' }, 400);
    }
    if (!limitParsed.ok) {
      return c.json({ error: 'Invalid limit parameter' }, 400);
    }

    let order: 'asc' | 'desc' | undefined;
    if (rawOrder !== undefined && rawOrder !== '') {
      if (!CHAPTER_ORDERS.has(rawOrder as 'asc' | 'desc')) {
        return c.json({ error: 'Invalid order parameter' }, 400);
      }
      order = rawOrder as 'asc' | 'desc';
    }

    const opts: GetChaptersOptions = {};
    if (lang) {
      opts.language = lang;
    }
    if (order) {
      opts.order = order;
    }
    if (offsetParsed.value !== undefined) {
      opts.offset = offsetParsed.value;
    }
    if (limitParsed.value !== undefined) {
      opts.limit = limitParsed.value;
    }

    const result = await adapter.getChapters(c.req.param('seriesId'), opts);
    return c.json(result);
  });

  app.get('/api/sources/:sourceId/chapters/:chapterId/pages', async (c) => {
    const adapter = registry.get(c.req.param('sourceId'));
    if (!adapter) {
      return c.json({ error: 'Source not found' }, 404);
    }

    const pages = await adapter.getChapterPages(c.req.param('chapterId'));
    return c.json(pages);
  });

  // Image proxy
  app.get('/api/proxy/image', createImageProxyHandler(registry, fetchFn));

  // Library
  app.get('/api/library', (c) => {
    const rawStatus = c.req.query('status');
    let status: LibraryStatus | undefined;
    if (rawStatus !== undefined && rawStatus !== '') {
      if (!isLibraryStatus(rawStatus)) {
        return c.json({ error: 'Invalid status parameter' }, 400);
      }
      status = rawStatus;
    }

    return c.json({ entries: repository.listLibrary(status) });
  });

  app.post('/api/library', async (c) => {
    const body = await parseJsonObject(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const { sourceId, seriesId, title, coverUrl, contentType, status } = body;

    if (
      !isNonEmptyString(sourceId) ||
      !isNonEmptyString(seriesId) ||
      !isNonEmptyString(title)
    ) {
      return c.json(
        { error: 'sourceId, seriesId, and title must be non-empty strings' },
        400,
      );
    }

    if (!isNullableString(coverUrl)) {
      return c.json({ error: 'coverUrl must be a string or null' }, 400);
    }

    if (!isContentType(contentType)) {
      return c.json({ error: 'Invalid contentType' }, 400);
    }

    if (!isLibraryStatus(status)) {
      return c.json({ error: 'Invalid status' }, 400);
    }

    const entry = repository.upsertLibraryEntry({
      sourceId: sourceId.trim(),
      seriesId: seriesId.trim(),
      title: title.trim(),
      coverUrl: coverUrl ?? null,
      contentType,
      status,
    });

    return c.json(entry, 201);
  });

  app.patch('/api/library/:sourceId/:seriesId', async (c) => {
    const body = await parseJsonObject(c);
    if (!body || !isLibraryStatus(body.status)) {
      return c.json({ error: 'Invalid status' }, 400);
    }

    const updated = repository.updateLibraryStatus(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
      body.status,
    );

    if (!updated) {
      return c.json({ error: 'Library entry not found' }, 404);
    }

    return c.json(updated);
  });

  app.delete('/api/library/:sourceId/:seriesId', (c) => {
    const removed = repository.removeLibraryEntry(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
    );

    if (!removed) {
      return c.json({ error: 'Library entry not found' }, 404);
    }

    return c.json({ deleted: true });
  });

  // Reading progress
  app.get('/api/progress', (c) => {
    const limitParsed = parseIntQuery(c.req.query('limit'), 1);
    if (!limitParsed.ok) {
      return c.json({ error: 'Invalid limit parameter' }, 400);
    }

    return c.json({ progress: repository.listProgress(limitParsed.value) });
  });

  app.get('/api/progress/:sourceId/:seriesId', (c) => {
    const progress = repository.getProgress(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
    );

    if (!progress) {
      return c.json({ error: 'Reading progress not found' }, 404);
    }

    return c.json(progress);
  });

  app.put('/api/progress/:sourceId/:seriesId', async (c) => {
    const body = await parseJsonObject(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const {
      seriesTitle,
      coverUrl,
      contentType,
      chapterId,
      chapterNumber,
      pageIndex,
      scrollRatio,
    } = body;

    if (!isNonEmptyString(seriesTitle) || !isNonEmptyString(chapterId)) {
      return c.json(
        { error: 'seriesTitle and chapterId must be non-empty strings' },
        400,
      );
    }

    if (!isNullableString(coverUrl)) {
      return c.json({ error: 'coverUrl must be a string or null' }, 400);
    }

    if (!isNullableString(chapterNumber)) {
      return c.json({ error: 'chapterNumber must be a string or null' }, 400);
    }

    if (!isContentType(contentType)) {
      return c.json({ error: 'Invalid contentType' }, 400);
    }

    if (
      typeof pageIndex !== 'number' ||
      !Number.isInteger(pageIndex) ||
      pageIndex < 0
    ) {
      return c.json(
        { error: 'pageIndex must be a non-negative integer' },
        400,
      );
    }

    if (
      typeof scrollRatio !== 'number' ||
      !Number.isFinite(scrollRatio) ||
      scrollRatio < 0 ||
      scrollRatio > 1
    ) {
      return c.json(
        { error: 'scrollRatio must be a number between 0 and 1' },
        400,
      );
    }

    const progress = repository.upsertProgress({
      sourceId: c.req.param('sourceId'),
      seriesId: c.req.param('seriesId'),
      seriesTitle: seriesTitle.trim(),
      coverUrl: coverUrl ?? null,
      contentType,
      chapterId: chapterId.trim(),
      chapterNumber: chapterNumber ?? null,
      pageIndex,
      scrollRatio,
    });

    return c.json(progress);
  });

  // Read chapters
  app.get('/api/read-chapters/:sourceId/:seriesId', (c) => {
    const chapters = repository.listReadChapters(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
    );
    return c.json({ chapters });
  });

  app.put('/api/read-chapters/:sourceId/:seriesId/:chapterId', (c) => {
    const record = repository.markChapterRead(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
      c.req.param('chapterId'),
    );
    return c.json(record);
  });

  app.delete('/api/read-chapters/:sourceId/:seriesId/:chapterId', (c) => {
    const removed = repository.unmarkChapterRead(
      c.req.param('sourceId'),
      c.req.param('seriesId'),
      c.req.param('chapterId'),
    );
    if (!removed) {
      return c.json({ error: 'Read chapter not found' }, 404);
    }
    return c.json({ deleted: true });
  });

  // Preferences
  app.get('/api/preferences', (c) => {
    return c.json(repository.getPreferences());
  });

  app.put('/api/preferences', async (c) => {
    const body = await parseJsonObject(c);
    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const current = repository.getPreferences();

    let readingMode: ReadingMode = current.readingMode;
    if (body.readingMode !== undefined) {
      if (!isReadingMode(body.readingMode)) {
        return c.json({ error: 'Invalid readingMode' }, 400);
      }
      readingMode = body.readingMode;
    }

    let direction: ReadingDirection = current.direction;
    if (body.direction !== undefined) {
      if (!isReadingDirection(body.direction)) {
        return c.json({ error: 'Invalid direction' }, 400);
      }
      direction = body.direction;
    }

    let fitMode: FitMode = current.fitMode;
    if (body.fitMode !== undefined) {
      if (!isFitMode(body.fitMode)) {
        return c.json({ error: 'Invalid fitMode' }, 400);
      }
      fitMode = body.fitMode;
    }

    let maxWidthPx: number = current.maxWidthPx;
    if (body.maxWidthPx !== undefined) {
      if (
        typeof body.maxWidthPx !== 'number' ||
        !Number.isFinite(body.maxWidthPx) ||
        body.maxWidthPx <= 0
      ) {
        return c.json({ error: 'maxWidthPx must be a positive number' }, 400);
      }
      maxWidthPx = Math.round(body.maxWidthPx);
    }

    let preferredLanguage: string = current.preferredLanguage;
    if (body.preferredLanguage !== undefined) {
      if (!isNonEmptyString(body.preferredLanguage)) {
        return c.json(
          { error: 'preferredLanguage must be a non-empty string' },
          400,
        );
      }
      preferredLanguage = body.preferredLanguage.trim();
    }

    let contentRatings: ContentRating[] = current.contentRatings;
    if (body.contentRatings !== undefined) {
      if (
        !Array.isArray(body.contentRatings) ||
        !body.contentRatings.every(isContentRating)
      ) {
        return c.json(
          { error: 'contentRatings must be an array of valid ratings' },
          400,
        );
      }
      contentRatings = [...body.contentRatings];
    }

    let readerBackground: ReaderBackground = current.readerBackground;
    if (body.readerBackground !== undefined) {
      if (!isReaderBackground(body.readerBackground)) {
        return c.json({ error: 'Invalid readerBackground' }, 400);
      }
      readerBackground = body.readerBackground;
    }

    const nextPrefs: ReaderPreferences = {
      readingMode,
      direction,
      fitMode,
      maxWidthPx,
      preferredLanguage,
      contentRatings,
      readerBackground,
    };

    const saved = repository.savePreferences(nextPrefs);
    return c.json(saved);
  });

  return app;
}
