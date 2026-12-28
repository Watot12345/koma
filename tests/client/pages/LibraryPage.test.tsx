import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../../src/client/api/client';
import { LibraryPage } from '../../../src/client/pages/LibraryPage';
import {
  DEFAULT_READER_PREFERENCES,
  type LibraryEntry,
  type ReadingProgress,
} from '../../../src/shared/types';

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    listSources: vi.fn().mockResolvedValue([]),
    searchSeries: vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    }),
    getSeries: vi.fn(),
    getChapters: vi.fn().mockResolvedValue({ chapters: [], total: 0 }),
    getChapterPages: vi.fn(),
    listLibrary: vi.fn().mockResolvedValue([]),
    addToLibrary: vi.fn(),
    updateLibraryStatus: vi.fn(),
    removeFromLibrary: vi.fn().mockResolvedValue(undefined),
    listProgress: vi.fn().mockResolvedValue([]),
    getProgress: vi.fn().mockResolvedValue(null),
    saveProgress: vi.fn(),
    listReadChapters: vi.fn().mockResolvedValue([]),
    markChapterRead: vi.fn(),
    unmarkChapterRead: vi.fn().mockResolvedValue(undefined),
    getPreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    updatePreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    ...overrides,
  };
}

const sampleEntries: LibraryEntry[] = [
  {
    sourceId: 'mangadex',
    seriesId: 'series-1',
    title: 'Solo Leveling',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover1',
    contentType: 'manhwa',
    status: 'reading',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-2',
    title: 'Vagabond',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover2',
    contentType: 'manga',
    status: 'plan_to_read',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-3',
    title: 'Monster',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover3',
    contentType: 'manga',
    status: 'completed',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-4',
    title: 'Tower of God',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover4',
    contentType: 'manhwa',
    status: 'on_hold',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-5',
    title: 'Abandoned Title',
    coverUrl: null,
    contentType: 'unknown',
    status: 'dropped',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

const sampleProgress: ReadingProgress[] = [
  {
    sourceId: 'mangadex',
    seriesId: 'unlisted-series',
    seriesTitle: 'Omniscient Reader',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover-orv',
    contentType: 'manhwa',
    chapterId: 'ch-12',
    chapterNumber: '12',
    pageIndex: 4,
    scrollRatio: 0.35,
    updatedAt: '2026-01-03T12:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-1',
    seriesTitle: 'Solo Leveling',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover1',
    contentType: 'manhwa',
    chapterId: 'ch-42',
    chapterNumber: '42',
    pageIndex: 0,
    scrollRatio: 0,
    updatedAt: '2026-01-03T10:00:00.000Z',
  },
];

afterEach(() => {
  cleanup();
  localStorage.removeItem('koma-view-mode');
  vi.restoreAllMocks();
});

describe('LibraryPage', () => {
  it('renders clean empty state with Koma logo and CTA link to /browse when library and progress are empty', async () => {
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue([]),
      listProgress: vi.fn().mockResolvedValue([]),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const browseLink = await screen.findByRole('link', { name: /browse/i });
    expect(browseLink).toHaveAttribute('href', '/browse');
    expect(screen.getByText('Koma')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /continue reading/i })).toBeNull();
    // Ensure zero hardcoded/demo series cards exist
    expect(screen.queryByText(/solo leveling/i)).toBeNull();
    expect(screen.queryByText(/vagabond/i)).toBeNull();
  });

  it('renders Continue Reading strip (including a series not in Library) and filters Library grid by status tabs', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue(sampleEntries),
      listProgress: vi.fn().mockResolvedValue(sampleProgress),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const continueHeading = await screen.findByRole('heading', {
      name: /continue reading/i,
    });
    const continueSection = continueHeading.closest('section')!;
    expect(
      continueSection.querySelector('.continue-strip'),
    ).not.toBeNull();
    expect(
      within(continueSection).getByText('Omniscient Reader'),
    ).toBeInTheDocument();
    expect(
      within(continueSection).getByText('Solo Leveling'),
    ).toBeInTheDocument();
    expect(
      within(continueSection).getByText(/Ch\. 12/),
    ).toBeInTheDocument();

    const libraryHeading = screen.getByRole('heading', { name: /^library$/i });
    const librarySection = libraryHeading.closest('section')!;

    // Default tab: All shows all 5 entries
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).getByText('Vagabond')).toBeInTheDocument();
    expect(within(librarySection).getByText('Monster')).toBeInTheDocument();
    expect(within(librarySection).getByText('Tower of God')).toBeInTheDocument();
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();

    // Filter by Reading
    await user.click(within(librarySection).getByRole('tab', { name: /^reading$/i }));
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Vagabond')).toBeNull();
    expect(within(librarySection).queryByText('Monster')).toBeNull();

    // Filter by Plan to Read
    await user.click(
      within(librarySection).getByRole('tab', { name: /plan to read/i }),
    );
    expect(within(librarySection).getByText('Vagabond')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Solo Leveling')).toBeNull();

    // Filter by Completed
    await user.click(
      within(librarySection).getByRole('tab', { name: /completed/i }),
    );
    expect(within(librarySection).getByText('Monster')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Vagabond')).toBeNull();

    // Filter by On Hold
    await user.click(within(librarySection).getByRole('tab', { name: /on hold/i }));
    expect(within(librarySection).getByText('Tower of God')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Monster')).toBeNull();

    // Filter by Dropped
    await user.click(within(librarySection).getByRole('tab', { name: /dropped/i }));
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Tower of God')).toBeNull();

    // Back to All
    await user.click(within(librarySection).getByRole('tab', { name: /^all$/i }));
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();
  });

  it('switches Library grid layout between Grid, Compact, and List, persists preference, and makes continue-strip keyboard scrollable', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue(sampleEntries),
      listProgress: vi.fn().mockResolvedValue(sampleProgress),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const libraryHeading = await screen.findByRole('heading', {
      name: /^library$/i,
    });
    const librarySection = libraryHeading.closest('section')!;
    const continueStrip = screen.getByRole('region', {
      name: /continue reading carousel/i,
    });
    expect(continueStrip).toHaveAttribute('tabindex', '0');

    const gridEl = librarySection.querySelector('.series-grid') as HTMLElement;
    const viewGroup = within(librarySection).getByRole('group', {
      name: /view layout/i,
    });

    await user.click(within(viewGroup).getByRole('button', { name: /^list$/i }));
    expect(gridEl).toHaveClass('series-grid--list');
    expect(gridEl).toHaveAttribute('data-view-mode', 'list');
    expect(localStorage.getItem('koma-view-mode')).toBe('list');

    await user.click(within(viewGroup).getByRole('button', { name: /^compact$/i }));
    expect(gridEl).toHaveClass('series-grid--compact');
    expect(gridEl).toHaveAttribute('data-view-mode', 'compact');
    expect(localStorage.getItem('koma-view-mode')).toBe('compact');
  });

  it('filters library by search query (case-insensitive) alongside status tab and sorts alphabetically by title', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue(sampleEntries),
      listProgress: vi.fn().mockResolvedValue([]),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    await screen.findByText('Solo Leveling');
    const libraryHeading = screen.getByRole('heading', { name: /^library$/i });
    const librarySection = libraryHeading.closest('section')!;

    // Sort alphabetically by title
    const sortSelect = within(librarySection).getByRole('combobox', {
      name: /sort library/i,
    });
    await user.selectOptions(sortSelect, 'title');

    const titles = Array.from(
      librarySection.querySelectorAll('.series-card__title'),
    ).map((el) => el.textContent);
    expect(titles).toEqual([
      'Abandoned Title',
      'Monster',
      'Solo Leveling',
      'Tower of God',
      'Vagabond',
    ]);

    // Filter by search query (case-insensitive)
    const searchInput = within(librarySection).getByRole('searchbox', {
      name: /filter library/i,
    });
    await user.type(searchInput, 'tower');
    expect(within(librarySection).getByText('Tower of God')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Solo Leveling')).toBeNull();
    expect(within(librarySection).queryByText('Monster')).toBeNull();

    // Combine with status tab that doesn't match Tower of God (on_hold)
    await user.click(
      within(librarySection).getByRole('tab', { name: /^reading$/i }),
    );
    expect(within(librarySection).queryByText('Tower of God')).toBeNull();
  });

  it('exports library backup JSON and imports backup JSON restoring entries and progress', async () => {
    const user = userEvent.setup();
    let capturedBlob: Blob | null = null;
    const originalCreateObjectURL = Object.getOwnPropertyDescriptor(
      URL,
      'createObjectURL',
    );
    const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
      URL,
      'revokeObjectURL',
    );
    const createObjectUrlSpy = vi.fn((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob;
      return 'blob:koma-backup';
    });
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      const addToLibrary = vi.fn().mockResolvedValue(sampleEntries[0]);
      const saveProgress = vi.fn().mockResolvedValue(sampleProgress[0]);
      const client = createMockClient({
        listLibrary: vi.fn().mockResolvedValue(sampleEntries),
        listProgress: vi.fn().mockResolvedValue(sampleProgress),
        addToLibrary,
        saveProgress,
      });

      render(
        <MemoryRouter>
          <LibraryPage client={client} />
        </MemoryRouter>,
      );

      // Export Backup
      const exportBtn = await screen.findByRole('button', {
        name: /export backup/i,
      });
      await user.click(exportBtn);

      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:koma-backup');
      expect(capturedBlob).not.toBeNull();

      const exportedText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      const exportedJson = JSON.parse(exportedText);
      expect(exportedJson.library).toHaveLength(sampleEntries.length);
      expect(exportedJson.progress).toHaveLength(sampleProgress.length);

      // Import Backup JSON
      const backupPayload = {
        version: 1,
        exportedAt: '2026-01-05T00:00:00.000Z',
        library: [sampleEntries[0]],
        progress: [sampleProgress[0]],
      };
      const file = new File([JSON.stringify(backupPayload)], 'koma-backup.json', {
        type: 'application/json',
      });
      const importInput = screen.getByLabelText(/import backup json/i);
      fireEvent.change(importInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(addToLibrary).toHaveBeenCalledWith({
          sourceId: sampleEntries[0].sourceId,
          seriesId: sampleEntries[0].seriesId,
          title: sampleEntries[0].title,
          coverUrl: sampleEntries[0].coverUrl,
          contentType: sampleEntries[0].contentType,
          status: sampleEntries[0].status,
        });
      });
      expect(saveProgress).toHaveBeenCalledWith(
        sampleProgress[0].sourceId,
        sampleProgress[0].seriesId,
        {
          seriesTitle: sampleProgress[0].seriesTitle,
          coverUrl: sampleProgress[0].coverUrl,
          contentType: sampleProgress[0].contentType,
          chapterId: sampleProgress[0].chapterId,
          chapterNumber: sampleProgress[0].chapterNumber,
          pageIndex: sampleProgress[0].pageIndex,
          scrollRatio: sampleProgress[0].scrollRatio,
        },
      );
      expect(
        await screen.findByText(/imported 1 library entr/i),
      ).toBeInTheDocument();
    } finally {
      if (originalCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
      } else {
        delete (URL as unknown as Record<string, unknown>).createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
      } else {
        delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
      }
    }
  });

  it('checks reading series for new unread chapters and shows New Updates section or caught-up status', async () => {
    const user = userEvent.setup();
    const getChapters = vi.fn().mockResolvedValue({
      chapters: [
        {
          id: 'ch-43',
          sourceId: 'mangadex',
          seriesId: 'series-1',
          chapterNumber: '43',
          volume: null,
          title: 'New Chapter',
          language: 'en',
          scanlationGroup: 'Team A',
          publishedAt: '2026-01-10T00:00:00.000Z',
          pageCount: 20,
        },
        {
          id: 'ch-42',
          sourceId: 'mangadex',
          seriesId: 'series-1',
          chapterNumber: '42',
          volume: null,
          title: 'Current Chapter',
          language: 'en',
          scanlationGroup: 'Team A',
          publishedAt: '2026-01-03T00:00:00.000Z',
          pageCount: 20,
        },
      ],
      total: 2,
    });
    const listReadChapters = vi.fn().mockResolvedValue([]);

    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue(sampleEntries),
      listProgress: vi.fn().mockResolvedValue(sampleProgress),
      getChapters,
      listReadChapters,
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const checkBtn = await screen.findByRole('button', {
      name: /check updates/i,
    });
    await user.click(checkBtn);

    expect(getChapters).toHaveBeenCalledWith('mangadex', 'series-1', {
      lang: 'en',
      order: 'desc',
      limit: 5,
    });
    const updatesHeading = await screen.findByRole('heading', {
      name: /new updates/i,
    });
    const updatesSection = updatesHeading.closest('section')!;
    const updateLink = within(updatesSection).getByRole('link', {
      name: /solo leveling.*ch\. 43/i,
    });
    expect(updateLink).toHaveAttribute(
      'href',
      '/read/mangadex/series-1/ch-43',
    );

    // Re-check when all caught up (ch-43 is now marked read)
    listReadChapters.mockResolvedValueOnce([
      {
        sourceId: 'mangadex',
        seriesId: 'series-1',
        chapterId: 'ch-43',
        readAt: '2026-01-11T00:00:00.000Z',
      },
    ]);
    await user.click(checkBtn);
    expect(
      await screen.findByText(/all caught up — no new chapters/i),
    ).toBeInTheDocument();
  });
});
