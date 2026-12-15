import {
  DEFAULT_READER_PREFERENCES,
  type ChapterPages,
  type ChapterSummary,
  type ContentType,
  type SearchParams,
  type SearchResult,
  type SeriesDetail,
  type SeriesSummary,
} from '../../shared/types';
import {
  SourceNotFoundError,
  SourceRateLimitError,
  type GetChaptersOptions,
  type SourceAdapter,
} from './types';

const MANGADEX_API_BASE = 'https://api.mangadex.org';
const MANGADEX_UPLOADS_BASE = 'https://uploads.mangadex.org';
const USER_AGENT = 'KomaReader/1.0';

type LocalizedRecord = Record<string, string | undefined>;

interface MangaDexRelationship {
  id: string;
  type: string;
  attributes?: {
    fileName?: string;
    name?: string;
  };
}

interface MangaDexTag {
  id: string;
  type: string;
  attributes?: {
    name?: LocalizedRecord;
  };
}

interface MangaDexMangaEntity {
  id: string;
  attributes: {
    title?: LocalizedRecord;
    altTitles?: LocalizedRecord[];
    description?: LocalizedRecord;
    originalLanguage?: string | null;
    status?: string | null;
    year?: number | null;
    tags?: MangaDexTag[];
  };
  relationships?: MangaDexRelationship[];
}

interface MangaDexCollectionResponse<T> {
  data: T[];
  total?: number;
  offset?: number;
  limit?: number;
}

interface MangaDexEntityResponse<T> {
  data: T;
}

interface MangaDexChapterEntity {
  id: string;
  attributes: {
    volume?: string | null;
    chapter?: string | null;
    title?: string | null;
    translatedLanguage?: string | null;
    publishAt?: string | null;
    readableAt?: string | null;
    createdAt?: string | null;
    pages?: number | null;
    externalUrl?: string | null;
  };
  relationships?: MangaDexRelationship[];
}

interface MangaDexAtHomeResponse {
  baseUrl: string;
  chapter: {
    hash: string;
    data: string[];
    dataSaver?: string[];
  };
}

function buildProxiedImageUrl(rawUrl: string): string {
  return `/api/proxy/image?source=mangadex&url=${encodeURIComponent(rawUrl)}`;
}

function inferContentType(originalLanguage?: string | null): ContentType {
  switch (originalLanguage) {
    case 'ko':
      return 'manhwa';
    case 'zh':
    case 'zh-hk':
      return 'manhua';
    case 'ja':
      return 'manga';
    default:
      return 'unknown';
  }
}

function contentTypeToOriginalLanguages(contentType?: ContentType): string[] {
  switch (contentType) {
    case 'manhwa':
      return ['ko'];
    case 'manhua':
      return ['zh', 'zh-hk'];
    case 'manga':
      return ['ja'];
    default:
      return [];
  }
}

function pickLocalized(
  record?: LocalizedRecord | null,
  preferred = 'en',
): string {
  if (!record) return '';
  const candidates = [preferred, 'en', 'ja-ro', 'ko-ro'];
  for (const key of candidates) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val;
    }
  }
  for (const val of Object.values(record)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val;
    }
  }
  return '';
}

function extractCoverUrl(manga: MangaDexMangaEntity): string | null {
  const coverRel = manga.relationships?.find(
    (rel) => rel.type === 'cover_art' && rel.attributes?.fileName,
  );
  const fileName = coverRel?.attributes?.fileName;
  if (!fileName) return null;
  const rawUrl = `${MANGADEX_UPLOADS_BASE}/covers/${manga.id}/${fileName}.512.jpg`;
  return buildProxiedImageUrl(rawUrl);
}

function extractTags(manga: MangaDexMangaEntity): string[] {
  return (manga.attributes.tags ?? [])
    .map((tag) => pickLocalized(tag.attributes?.name))
    .filter((name) => name.length > 0);
}

function normalizeSeriesSummary(manga: MangaDexMangaEntity): SeriesSummary {
  return {
    sourceId: 'mangadex',
    id: manga.id,
    title: pickLocalized(manga.attributes.title),
    coverUrl: extractCoverUrl(manga),
    status: manga.attributes.status ?? 'unknown',
    contentType: inferContentType(manga.attributes.originalLanguage),
    tags: extractTags(manga),
    year: manga.attributes.year ?? null,
  };
}

function extractRelationshipNames(
  relationships: MangaDexRelationship[] | undefined,
  type: string,
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const rel of relationships ?? []) {
    if (rel.type === type && rel.attributes?.name) {
      const name = rel.attributes.name;
      if (!seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names;
}

function normalizeNullableString(value?: string | null): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  return value;
}

function parseRetryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

export class MangaDexAdapter implements SourceAdapter {
  readonly id = 'mangadex';
  readonly name = 'MangaDex';
  readonly allowedImageHosts: readonly string[] = [
    'uploads.mangadex.org',
    '*.mangadex.network',
  ];

  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = fetch) {
    this.fetchFn = fetchFn;
  }

  private async requestJson<T>(url: URL): Promise<T>;
  private async requestJson<T>(
    url: URL,
    opts: { allowNotFound: true },
  ): Promise<T | null>;
  private async requestJson<T>(
    url: URL,
    opts?: { allowNotFound?: boolean },
  ): Promise<T | null> {
    const response = await this.fetchFn(url.toString(), {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (response.status === 429) {
      const retryAfterSec = parseRetryAfterSeconds(
        response.headers.get('Retry-After'),
      );
      throw new SourceRateLimitError(
        'MangaDex rate limit exceeded',
        retryAfterSec,
      );
    }

    if (response.status === 404) {
      if (opts?.allowNotFound) {
        return null;
      }
      throw new SourceNotFoundError(
        `MangaDex resource not found: ${url.pathname}`,
      );
    }

    if (!response.ok) {
      throw new Error(
        `MangaDex API request failed: ${response.status} ${response.statusText}`,
      );
    }

    return (await response.json()) as T;
  }

  async search(params: SearchParams): Promise<SearchResult> {
    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;
    const url = new URL(`${MANGADEX_API_BASE}/manga`);

    url.searchParams.append('includes[]', 'cover_art');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    const ratings =
      params.contentRatings && params.contentRatings.length > 0
        ? params.contentRatings
        : DEFAULT_READER_PREFERENCES.contentRatings;
    for (const rating of ratings) {
      url.searchParams.append('contentRating[]', rating);
    }

    for (const lang of contentTypeToOriginalLanguages(params.contentType)) {
      url.searchParams.append('originalLanguage[]', lang);
    }

    const query = params.q?.trim();
    if (query) {
      url.searchParams.set('title', query);
    } else {
      url.searchParams.set('order[followedCount]', 'desc');
    }

    if (params.status) {
      url.searchParams.append('status[]', params.status);
    }

    if (params.tags && params.tags.length > 0) {
      for (const tag of params.tags) {
        url.searchParams.append('includedTags[]', tag);
      }
    }

    const payload =
      await this.requestJson<MangaDexCollectionResponse<MangaDexMangaEntity>>(
        url,
      );
    const items = (payload.data ?? []).map(normalizeSeriesSummary);

    return {
      items,
      total: payload.total ?? items.length,
      offset: payload.offset ?? offset,
      limit: payload.limit ?? limit,
    };
  }

  async getSeries(seriesId: string): Promise<SeriesDetail | null> {
    const url = new URL(
      `${MANGADEX_API_BASE}/manga/${encodeURIComponent(seriesId)}`,
    );
    url.searchParams.append('includes[]', 'cover_art');
    url.searchParams.append('includes[]', 'author');
    url.searchParams.append('includes[]', 'artist');

    const payload = await this.requestJson<
      MangaDexEntityResponse<MangaDexMangaEntity>
    >(url, { allowNotFound: true });

    if (!payload) {
      return null;
    }

    const manga = payload.data;
    const summary = normalizeSeriesSummary(manga);

    const altTitlesSet = new Set<string>();
    for (const altRecord of manga.attributes.altTitles ?? []) {
      for (const value of Object.values(altRecord)) {
        if (typeof value === 'string' && value.trim().length > 0) {
          altTitlesSet.add(value);
        }
      }
    }

    return {
      ...summary,
      description: pickLocalized(manga.attributes.description),
      authors: extractRelationshipNames(manga.relationships, 'author'),
      artists: extractRelationshipNames(manga.relationships, 'artist'),
      altTitles: Array.from(altTitlesSet),
    };
  }

  async getChapters(
    seriesId: string,
    opts: GetChaptersOptions = {},
  ): Promise<{ chapters: ChapterSummary[]; total: number }> {
    const language = opts.language ?? DEFAULT_READER_PREFERENCES.preferredLanguage;
    const order = opts.order ?? 'desc';
    const limit = opts.limit ?? 100;
    const offset = opts.offset ?? 0;

    const url = new URL(
      `${MANGADEX_API_BASE}/manga/${encodeURIComponent(seriesId)}/feed`,
    );
    url.searchParams.append('translatedLanguage[]', language);
    url.searchParams.append('includes[]', 'scanlation_group');
    url.searchParams.set('order[chapter]', order);
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    const payload =
      await this.requestJson<MangaDexCollectionResponse<MangaDexChapterEntity>>(
        url,
      );

    const chapters: ChapterSummary[] = (payload.data ?? []).map((item) => {
      const groupRel = item.relationships?.find(
        (rel) => rel.type === 'scanlation_group' && rel.attributes?.name,
      );
      return {
        id: item.id,
        sourceId: this.id,
        seriesId,
        chapterNumber: normalizeNullableString(item.attributes.chapter),
        volume: normalizeNullableString(item.attributes.volume),
        title: normalizeNullableString(item.attributes.title),
        language: item.attributes.translatedLanguage ?? language,
        scanlationGroup: groupRel?.attributes?.name ?? null,
        publishedAt:
          item.attributes.publishAt ??
          item.attributes.readableAt ??
          item.attributes.createdAt ??
          null,
        pageCount:
          typeof item.attributes.pages === 'number' ? item.attributes.pages : 0,
      };
    });

    return {
      chapters,
      total: payload.total ?? chapters.length,
    };
  }

  async getChapterPages(chapterId: string): Promise<ChapterPages> {
    const url = new URL(
      `${MANGADEX_API_BASE}/at-home/server/${encodeURIComponent(chapterId)}`,
    );
    const payload = await this.requestJson<MangaDexAtHomeResponse>(url);

    const baseUrl = payload.baseUrl.replace(/\/+$/, '');
    const hash = payload.chapter?.hash ?? '';
    const fileNames = payload.chapter?.data ?? [];

    return {
      chapterId,
      sourceId: this.id,
      pages: fileNames.map((fileName, index) => ({
        index,
        imageUrl: buildProxiedImageUrl(`${baseUrl}/data/${hash}/${fileName}`),
      })),
    };
  }
}
