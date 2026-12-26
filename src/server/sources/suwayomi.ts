import type {
  ChapterPages,
  ChapterSummary,
  ContentType,
  SearchParams,
  SearchResult,
  SeriesDetail,
  SeriesSummary,
} from '../../shared/types';
import {
  SourceNotFoundError,
  type GetChaptersOptions,
  type SourceAdapter,
} from './types';

const SOURCE_ID = 'suwayomi';
const SOURCE_NAME = 'Suwayomi (Extensions)';
const USER_AGENT = 'KomaReader/1.0';

interface SuwayomiMangaNode {
  id: number;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  status?: string | null;
  genre?: string[] | null;
  author?: string | null;
  artist?: string | null;
}

interface SuwayomiChapterNode {
  id: number;
  chapterNumber?: number | null;
  name?: string | null;
  scanlator?: string | null;
  uploadDate?: string | number | null;
  pageCount?: number | null;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

function inferContentType(genres: readonly string[]): ContentType {
  const lower = genres.map((g) => g.toLowerCase());
  if (
    lower.some(
      (g) => g.includes('manhwa') || g.includes('webtoon') || g.includes('long strip'),
    )
  ) {
    return 'manhwa';
  }
  if (lower.some((g) => g.includes('manhua'))) {
    return 'manhua';
  }
  return 'manga';
}

function normalizeStatus(rawStatus: string | null | undefined): string {
  if (!rawStatus) return 'unknown';
  return rawStatus.trim().toLowerCase();
}

function parseUploadDate(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  const date = new Date(num);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export class SuwayomiAdapter implements SourceAdapter {
  readonly id = SOURCE_ID;
  readonly name = SOURCE_NAME;
  readonly allowedImageHosts: readonly string[];

  private readonly origin: string;
  private readonly graphqlUrl: string;

  constructor(
    baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly authHeader?: string,
  ) {
    const parsed = new URL(baseUrl);
    this.origin = parsed.origin;
    this.allowedImageHosts = [this.origin];
    this.graphqlUrl = `${this.origin}/api/graphql`;
  }

  private proxyUrl(rawPath: string | null | undefined): string | null {
    if (!rawPath) return null;
    const absoluteUrl = new URL(rawPath, this.origin).toString();
    return `/api/proxy/image?source=${SOURCE_ID}&url=${encodeURIComponent(absoluteUrl)}`;
  }

  private async graphql<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': USER_AGENT,
    };
    if (this.authHeader?.trim()) {
      headers.Authorization = this.authHeader.trim();
    }

    const response = await this.fetchFn(this.graphqlUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });

    if (response.status === 404) {
      throw new SourceNotFoundError('Suwayomi resource not found');
    }
    if (!response.ok) {
      throw new Error(`Suwayomi GraphQL request failed: ${response.status}`);
    }

    const payload = (await response.json()) as GraphQLResponse<T>;
    return (payload.data ?? {}) as T;
  }

  private mapSummary(node: SuwayomiMangaNode): SeriesSummary {
    const tags = Array.isArray(node.genre) ? node.genre : [];
    return {
      sourceId: SOURCE_ID,
      id: String(node.id),
      title: node.title,
      coverUrl: this.proxyUrl(node.thumbnailUrl),
      status: normalizeStatus(node.status),
      contentType: inferContentType(tags),
      tags,
      year: null,
    };
  }

  async search(params: SearchParams): Promise<SearchResult> {
    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;

    const filter: Record<string, unknown> = {};
    if (params.q?.trim()) {
      filter.title = { includesInsensitive: params.q.trim() };
    }

    const data = await this.graphql<{
      mangas?: { totalCount?: number; nodes?: SuwayomiMangaNode[] };
    }>(
      `query SearchMangas($first: Int, $offset: Int, $filter: MangaFilterInput) {
        mangas(first: $first, offset: $offset, filter: $filter) {
          totalCount
          nodes {
            id
            title
            thumbnailUrl
            status
            genre
          }
        }
      }`,
      {
        first: limit,
        offset,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      },
    );

    const nodes = data.mangas?.nodes ?? [];
    const items = nodes.map((node) => this.mapSummary(node));

    return {
      items,
      total: data.mangas?.totalCount ?? items.length,
      offset,
      limit,
    };
  }

  async getSeries(seriesId: string): Promise<SeriesDetail | null> {
    const id = Number(seriesId);
    if (!Number.isFinite(id)) return null;

    const data = await this.graphql<{ manga?: SuwayomiMangaNode | null }>(
      `query GetManga($id: Int!) {
        manga(id: $id) {
          id
          title
          description
          thumbnailUrl
          status
          genre
          author
          artist
        }
      }`,
      { id },
    );

    const node = data.manga;
    if (!node) return null;

    return {
      ...this.mapSummary(node),
      description: node.description ?? '',
      authors: node.author ? [node.author] : [],
      artists: node.artist ? [node.artist] : [],
      altTitles: [],
    };
  }

  async getChapters(
    seriesId: string,
    opts: GetChaptersOptions = {},
  ): Promise<{ chapters: ChapterSummary[]; total: number }> {
    const id = Number(seriesId);
    if (!Number.isFinite(id)) {
      throw new SourceNotFoundError(`Series not found: ${seriesId}`);
    }

    const orderType = opts.order === 'desc' ? 'DESC' : 'ASC';
    const first = opts.limit ?? 500;
    const offset = opts.offset ?? 0;

    const data = await this.graphql<{
      manga?: {
        id: number;
        chapters?: { totalCount?: number; nodes?: SuwayomiChapterNode[] };
      } | null;
    }>(
      `query GetChapters($id: Int!, $first: Int, $offset: Int, $orderType: SortOrder) {
        manga(id: $id) {
          id
          chapters(first: $first, offset: $offset, orderBy: CHAPTER_NUMBER, orderByType: $orderType) {
            totalCount
            nodes {
              id
              chapterNumber
              name
              scanlator
              uploadDate
              pageCount
            }
          }
        }
      }`,
      { id, first, offset, orderType },
    );

    if (!data.manga) {
      throw new SourceNotFoundError(`Series not found: ${seriesId}`);
    }

    const nodes = data.manga.chapters?.nodes ?? [];
    const chapters: ChapterSummary[] = nodes.map((ch) => ({
      id: String(ch.id),
      sourceId: SOURCE_ID,
      seriesId,
      chapterNumber:
        typeof ch.chapterNumber === 'number' && Number.isFinite(ch.chapterNumber)
          ? String(ch.chapterNumber)
          : null,
      volume: null,
      title: ch.name ?? null,
      language: opts.language ?? 'en',
      scanlationGroup: ch.scanlator ?? null,
      publishedAt: parseUploadDate(ch.uploadDate),
      pageCount: typeof ch.pageCount === 'number' ? ch.pageCount : 0,
    }));

    return {
      chapters,
      total: data.manga.chapters?.totalCount ?? chapters.length,
    };
  }

  async getChapterPages(chapterId: string): Promise<ChapterPages> {
    const id = Number(chapterId);
    if (!Number.isFinite(id)) {
      throw new SourceNotFoundError(`Chapter not found: ${chapterId}`);
    }

    const data = await this.graphql<{
      fetchChapterPages?: { pages?: string[] } | null;
    }>(
      `mutation FetchChapterPages($chapterId: Int!) {
        fetchChapterPages(input: { chapterId: $chapterId }) {
          pages
        }
      }`,
      { chapterId: id },
    );

    const rawPages = data.fetchChapterPages?.pages;
    if (!rawPages) {
      throw new SourceNotFoundError(`Chapter not found: ${chapterId}`);
    }

    return {
      chapterId,
      sourceId: SOURCE_ID,
      pages: rawPages.map((rawPath, index) => ({
        index,
        imageUrl: this.proxyUrl(rawPath) ?? '',
      })),
    };
  }
}
