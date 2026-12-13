import type {
  ChapterPages,
  ChapterSummary,
  ContentType,
  LibraryEntry,
  LibraryStatus,
  ReadChapter,
  ReaderPreferences,
  ReadingProgress,
  SearchParams,
  SearchResult,
  SeriesDetail,
  SourceInfo,
} from '../../shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly retryAfterSec?: number;

  constructor(
    status: number,
    message = `Request failed with status ${status}`,
    retryAfterSec?: number,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface GetChaptersParams {
  lang?: string;
  order?: 'asc' | 'desc';
  offset?: number;
  limit?: number;
}

export interface ChaptersResult {
  chapters: ChapterSummary[];
  total: number;
}

export interface UpsertLibraryInput {
  sourceId: string;
  seriesId: string;
  title: string;
  coverUrl: string | null;
  contentType: ContentType;
  status: LibraryStatus;
}

export interface SaveProgressInput {
  seriesTitle: string;
  coverUrl: string | null;
  contentType: ContentType;
  chapterId: string;
  chapterNumber: string | null;
  pageIndex: number;
  scrollRatio: number;
}

export interface ApiClient {
  listSources(): Promise<SourceInfo[]>;
  searchSeries(sourceId: string, params?: SearchParams): Promise<SearchResult>;
  getSeries(sourceId: string, seriesId: string): Promise<SeriesDetail>;
  getChapters(
    sourceId: string,
    seriesId: string,
    params?: GetChaptersParams,
  ): Promise<ChaptersResult>;
  getChapterPages(
    sourceId: string,
    chapterId: string,
    signal?: AbortSignal,
  ): Promise<ChapterPages>;

  listLibrary(status?: LibraryStatus): Promise<LibraryEntry[]>;
  addToLibrary(input: UpsertLibraryInput): Promise<LibraryEntry>;
  updateLibraryStatus(
    sourceId: string,
    seriesId: string,
    status: LibraryStatus,
  ): Promise<LibraryEntry>;
  removeFromLibrary(sourceId: string, seriesId: string): Promise<void>;

  listProgress(limit?: number): Promise<ReadingProgress[]>;
  getProgress(
    sourceId: string,
    seriesId: string,
  ): Promise<ReadingProgress | null>;
  saveProgress(
    sourceId: string,
    seriesId: string,
    input: SaveProgressInput,
  ): Promise<ReadingProgress>;

  listReadChapters(sourceId: string, seriesId: string): Promise<ReadChapter[]>;
  markChapterRead(
    sourceId: string,
    seriesId: string,
    chapterId: string,
  ): Promise<ReadChapter>;
  unmarkChapterRead(
    sourceId: string,
    seriesId: string,
    chapterId: string,
  ): Promise<void>;

  getPreferences(): Promise<ReaderPreferences>;
  updatePreferences(
    prefs: Partial<ReaderPreferences>,
  ): Promise<ReaderPreferences>;
}

function parseRetryAfter(
  headerValue: string | null,
  bodyRetryAfter: unknown,
): number | undefined {
  if (typeof bodyRetryAfter === 'number' && Number.isFinite(bodyRetryAfter)) {
    return bodyRetryAfter;
  }
  if (headerValue && /^\d+$/.test(headerValue.trim())) {
    return Number(headerValue.trim());
  }
  return undefined;
}

export function createApiClient(
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): ApiClient {
  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetchFn(url, {
      ...init,
      headers: {
        ...(init?.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...init?.headers,
      },
    });

    if (!response.ok) {
      let message = `Request failed with status ${response.status}`;
      let bodyRetryAfter: unknown;
      try {
        const data = (await response.json()) as {
          error?: unknown;
          retryAfterSec?: unknown;
        };
        if (typeof data.error === 'string' && data.error.trim().length > 0) {
          message = data.error;
        }
        bodyRetryAfter = data.retryAfterSec;
      } catch {
        // Non-JSON error body; keep status-based message.
      }
      const retryAfterSec = parseRetryAfter(
        response.headers.get('Retry-After'),
        bodyRetryAfter,
      );
      throw new ApiError(response.status, message, retryAfterSec);
    }

    return (await response.json()) as T;
  }

  return {
    async listSources() {
      const data = await request<{ sources: SourceInfo[] }>('/api/sources');
      return data.sources;
    },

    async searchSeries(sourceId, params = {}) {
      const searchParams = new URLSearchParams();
      if (params.q && params.q.trim().length > 0) {
        searchParams.set('q', params.q.trim());
      }
      if (params.tags && params.tags.length > 0) {
        searchParams.set('tags', params.tags.join(','));
      }
      if (params.status && params.status.trim().length > 0) {
        searchParams.set('status', params.status.trim());
      }
      if (params.contentType) {
        searchParams.set('contentType', params.contentType);
      }
      if (params.contentRatings && params.contentRatings.length > 0) {
        searchParams.set('contentRatings', params.contentRatings.join(','));
      }
      if (params.offset !== undefined) {
        searchParams.set('offset', String(params.offset));
      }
      if (params.limit !== undefined) {
        searchParams.set('limit', String(params.limit));
      }

      const qs = searchParams.toString();
      const url = `/api/sources/${encodeURIComponent(sourceId)}/search${qs ? `?${qs}` : ''}`;
      return request<SearchResult>(url);
    },

    async getSeries(sourceId, seriesId) {
      return request<SeriesDetail>(
        `/api/sources/${encodeURIComponent(sourceId)}/series/${encodeURIComponent(seriesId)}`,
      );
    },

    async getChapters(sourceId, seriesId, params = {}) {
      const searchParams = new URLSearchParams();
      if (params.lang && params.lang.trim().length > 0) {
        searchParams.set('lang', params.lang.trim());
      }
      if (params.order) {
        searchParams.set('order', params.order);
      }
      if (params.offset !== undefined) {
        searchParams.set('offset', String(params.offset));
      }
      if (params.limit !== undefined) {
        searchParams.set('limit', String(params.limit));
      }

      const qs = searchParams.toString();
      const url = `/api/sources/${encodeURIComponent(sourceId)}/series/${encodeURIComponent(seriesId)}/chapters${qs ? `?${qs}` : ''}`;
      return request<ChaptersResult>(url);
    },

    async getChapterPages(sourceId, chapterId, signal) {
      return request<ChapterPages>(
        `/api/sources/${encodeURIComponent(sourceId)}/chapters/${encodeURIComponent(chapterId)}/pages`,
        signal ? { signal } : undefined,
      );
    },

    async listLibrary(status) {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const data = await request<{ entries: LibraryEntry[] }>(
        `/api/library${qs}`,
      );
      return data.entries;
    },

    async addToLibrary(input) {
      return request<LibraryEntry>('/api/library', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async updateLibraryStatus(sourceId, seriesId, status) {
      return request<LibraryEntry>(
        `/api/library/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      );
    },

    async removeFromLibrary(sourceId, seriesId) {
      await request<{ deleted: boolean }>(
        `/api/library/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`,
        { method: 'DELETE' },
      );
    },

    async listProgress(limit) {
      const qs = limit !== undefined ? `?limit=${limit}` : '';
      const data = await request<{ progress: ReadingProgress[] }>(
        `/api/progress${qs}`,
      );
      return data.progress;
    },

    async getProgress(sourceId, seriesId) {
      try {
        return await request<ReadingProgress>(
          `/api/progress/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`,
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async saveProgress(sourceId, seriesId, input) {
      return request<ReadingProgress>(
        `/api/progress/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(input),
        },
      );
    },

    async listReadChapters(sourceId, seriesId) {
      const data = await request<{ chapters: ReadChapter[] }>(
        `/api/read-chapters/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`,
      );
      return data.chapters;
    },

    async markChapterRead(sourceId, seriesId, chapterId) {
      return request<ReadChapter>(
        `/api/read-chapters/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`,
        { method: 'PUT' },
      );
    },

    async unmarkChapterRead(sourceId, seriesId, chapterId) {
      await request<{ deleted: boolean }>(
        `/api/read-chapters/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`,
        { method: 'DELETE' },
      );
    },

    async getPreferences() {
      return request<ReaderPreferences>('/api/preferences');
    },

    async updatePreferences(prefs) {
      return request<ReaderPreferences>('/api/preferences', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      });
    },
  };
}

export const apiClient: ApiClient = createApiClient();
