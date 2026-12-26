export type ContentType = 'manga' | 'manhwa' | 'manhua' | 'unknown';

export type LibraryStatus =
  | 'reading'
  | 'plan_to_read'
  | 'completed'
  | 'on_hold'
  | 'dropped';

export type ReadingMode = 'auto' | 'long-strip' | 'single-page' | 'double-page';

export type ReadingDirection = 'auto' | 'ltr' | 'rtl';

export type FitMode = 'width' | 'height' | 'original';

export type ReaderBackground = 'default' | 'oled' | 'sepia';

export type ContentRating = 'safe' | 'suggestive' | 'erotica' | 'pornographic';

export interface SeriesSummary {
  sourceId: string;
  id: string;
  title: string;
  coverUrl: string | null;
  status: string;
  contentType: ContentType;
  tags: string[];
  year: number | null;
}

export interface SeriesDetail extends SeriesSummary {
  description: string;
  authors: string[];
  artists: string[];
  altTitles: string[];
}

export interface ChapterSummary {
  id: string;
  sourceId: string;
  seriesId: string;
  chapterNumber: string | null;
  volume: string | null;
  title: string | null;
  language: string;
  scanlationGroup: string | null;
  publishedAt: string | null;
  pageCount: number;
}

export interface ChapterPage {
  index: number;
  imageUrl: string;
}

export interface ChapterPages {
  chapterId: string;
  sourceId: string;
  pages: ChapterPage[];
}

export interface LibraryEntry {
  sourceId: string;
  seriesId: string;
  title: string;
  coverUrl: string | null;
  contentType: ContentType;
  status: LibraryStatus;
  addedAt: string;
  updatedAt: string;
}

export interface ReadingProgress {
  sourceId: string;
  seriesId: string;
  seriesTitle: string;
  coverUrl: string | null;
  contentType: ContentType;
  chapterId: string;
  chapterNumber: string | null;
  pageIndex: number;
  scrollRatio: number;
  updatedAt: string;
}

export interface ReadChapter {
  sourceId: string;
  seriesId: string;
  chapterId: string;
  readAt: string;
}

export interface ReaderPreferences {
  readingMode: ReadingMode;
  direction: ReadingDirection;
  fitMode: FitMode;
  maxWidthPx: number;
  preferredLanguage: string;
  contentRatings: ContentRating[];
  readerBackground: ReaderBackground;
}

export interface SearchParams {
  q?: string;
  tags?: string[];
  status?: string;
  contentType?: ContentType;
  contentRatings?: ContentRating[];
  offset?: number;
  limit?: number;
}

export interface SearchResult {
  items: SeriesSummary[];
  total: number;
  offset: number;
  limit: number;
}

export interface SourceInfo {
  id: string;
  name: string;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  readingMode: 'auto',
  direction: 'auto',
  fitMode: 'width',
  maxWidthPx: 900,
  preferredLanguage: 'en',
  contentRatings: ['safe', 'suggestive'],
  readerBackground: 'default',
};
