import type {
  ChapterPages,
  ChapterSummary,
  SearchParams,
  SearchResult,
  SeriesDetail,
  SourceInfo,
} from '../../shared/types';

export class SourceRateLimitError extends Error {
  readonly retryAfterSec?: number;

  constructor(message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'SourceRateLimitError';
    this.retryAfterSec = retryAfterSec;
  }
}

export class SourceNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceNotFoundError';
  }
}

export interface GetChaptersOptions {
  language?: string;
  order?: 'asc' | 'desc';
  offset?: number;
  limit?: number;
}

export interface SourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly allowedImageHosts: readonly string[];
  search(params: SearchParams): Promise<SearchResult>;
  getSeries(seriesId: string): Promise<SeriesDetail | null>;
  getChapters(
    seriesId: string,
    opts?: GetChaptersOptions,
  ): Promise<{ chapters: ChapterSummary[]; total: number }>;
  getChapterPages(chapterId: string): Promise<ChapterPages>;
}

export class SourceRegistry {
  private readonly adapters = new Map<string, SourceAdapter>();

  register(adapter: SourceAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): SourceAdapter | undefined {
    return this.adapters.get(id);
  }

  list(): SourceInfo[] {
    return Array.from(this.adapters.values()).map(({ id, name }) => ({
      id,
      name,
    }));
  }
}
