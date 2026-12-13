import { describe, expect, it } from 'vitest';
import { resolveReaderSettings } from '../../src/shared/readerMode';

describe('resolveReaderSettings', () => {
  it('auto-selects long-strip ltr for manhwa and manhua', () => {
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manhwa'))
      .toEqual({ readingMode: 'long-strip', direction: 'ltr' });
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manhua'))
      .toEqual({ readingMode: 'long-strip', direction: 'ltr' });
  });

  it('auto-selects single-page rtl for manga and unknown', () => {
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'manga'))
      .toEqual({ readingMode: 'single-page', direction: 'rtl' });
    expect(resolveReaderSettings({ readingMode: 'auto', direction: 'auto' }, 'unknown'))
      .toEqual({ readingMode: 'single-page', direction: 'rtl' });
  });

  it('honors explicit user overrides over auto-detection', () => {
    expect(resolveReaderSettings({ readingMode: 'double-page', direction: 'ltr' }, 'manga'))
      .toEqual({ readingMode: 'double-page', direction: 'ltr' });
  });
});
