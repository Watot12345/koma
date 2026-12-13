import type {
  ContentType,
  ReaderPreferences,
  ReadingDirection,
  ReadingMode,
} from './types';

export interface ResolvedReaderSettings {
  readingMode: Exclude<ReadingMode, 'auto'>;
  direction: Exclude<ReadingDirection, 'auto'>;
}

export function resolveReaderSettings(
  prefs: Pick<ReaderPreferences, 'readingMode' | 'direction'>,
  contentType: ContentType,
): ResolvedReaderSettings {
  const isLongStripFormat = contentType === 'manhwa' || contentType === 'manhua';

  const readingMode: Exclude<ReadingMode, 'auto'> =
    prefs.readingMode === 'auto'
      ? isLongStripFormat
        ? 'long-strip'
        : 'single-page'
      : prefs.readingMode;

  const direction: Exclude<ReadingDirection, 'auto'> =
    prefs.direction === 'auto'
      ? isLongStripFormat
        ? 'ltr'
        : 'rtl'
      : prefs.direction;

  return { readingMode, direction };
}
