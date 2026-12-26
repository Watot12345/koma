import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../../src/client/api/client';
import { SeriesDetailPage } from '../../../src/client/pages/SeriesDetailPage';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterSummary,
  type LibraryEntry,
  type ReadChapter,
  type ReadingProgress,
  type SeriesDetail,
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
    getSeries: vi.fn().mockResolvedValue(sampleSeries),
    getChapters: vi.fn().mockResolvedValue({
      chapters: sampleChapters,
      total: sampleChapters.length,
    }),
    getChapterPages: vi.fn(),
    listLibrary: vi.fn().mockResolvedValue([]),
    addToLibrary: vi.fn().mockImplementation(async (input) => ({
      ...input,
      addedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })),
    updateLibraryStatus: vi.fn().mockImplementation(async (sourceId, seriesId, status) => ({
      sourceId,
      seriesId,
      title: sampleSeries.title,
      coverUrl: sampleSeries.coverUrl,
      contentType: sampleSeries.contentType,
      status,
      addedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })),
    removeFromLibrary: vi.fn().mockResolvedValue(undefined),
    listProgress: vi.fn().mockResolvedValue([]),
    getProgress: vi.fn().mockResolvedValue(null),
    saveProgress: vi.fn(),
    listReadChapters: vi.fn().mockResolvedValue([]),
    markChapterRead: vi.fn().mockImplementation(async (sourceId, seriesId, chapterId) => ({
      sourceId,
      seriesId,
      chapterId,
      readAt: '2026-01-03T00:00:00.000Z',
    })),
    unmarkChapterRead: vi.fn().mockResolvedValue(undefined),
    getPreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    updatePreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    ...overrides,
  };
}

const sampleSeries: SeriesDetail = {
  sourceId: 'mangadex',
  id: 'series-1',
  title: 'Solo Leveling',
  coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover1',
  status: 'completed',
  contentType: 'manhwa',
  tags: ['Action', 'Fantasy', 'Monsters'],
  year: 2018,
  description: 'A weak hunter awakens a mysterious system that lets him level up.',
  authors: ['Chugong'],
  artists: ['DUBU (REDICE STUDIO)'],
  altTitles: ['Na Honjaman Level Up'],
};

const sampleChapters: ChapterSummary[] = [
  {
    id: 'ch-1',
    sourceId: 'mangadex',
    seriesId: 'series-1',
    chapterNumber: '1',
    volume: '1',
    title: 'The Weakest Hunter',
    language: 'en',
    scanlationGroup: 'Asura Scans',
    publishedAt: '2026-01-01T00:00:00.000Z',
    pageCount: 24,
  },
  {
    id: 'ch-2',
    sourceId: 'mangadex',
    seriesId: 'series-1',
    chapterNumber: '2',
    volume: '1',
    title: 'Double Dungeon',
    language: 'en',
    scanlationGroup: 'Flame Comics',
    publishedAt: '2026-01-02T00:00:00.000Z',
    pageCount: 30,
  },
  {
    id: 'ch-oneshot',
    sourceId: 'mangadex',
    seriesId: 'series-1',
    chapterNumber: null,
    volume: null,
    title: 'Side Story',
    language: 'en',
    scanlationGroup: 'Solo Team',
    publishedAt: '2026-01-03T00:00:00.000Z',
    pageCount: 18,
  },
];

function renderPage(client: ApiClient, route = '/series/mangadex/series-1') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route
          path="/series/:sourceId/:seriesId"
          element={<SeriesDetailPage client={client} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
});

describe('SeriesDetailPage', () => {
  it('renders hero cover with fetchpriority="high" (no loading="lazy"), metadata, tags, and chapter list with Oneshot and scanlationGroup', async () => {
    const client = createMockClient();

    renderPage(client);

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Solo Leveling',
    });
    expect(heading).toBeInTheDocument();

    const cover = screen.getByRole('img', { name: 'Solo Leveling' });
    expect(cover).toHaveAttribute('src', sampleSeries.coverUrl);
    expect(cover).toHaveAttribute('fetchpriority', 'high');
    expect(cover).not.toHaveAttribute('loading', 'lazy');

    expect(screen.getByText('manhwa')).toBeInTheDocument();
    expect(screen.getByText(/Chugong/)).toBeInTheDocument();
    expect(screen.getByText(/DUBU \(REDICE STUDIO\)/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'A weak hunter awakens a mysterious system that lets him level up.',
      ),
    ).toBeInTheDocument();

    expect(screen.getByText('Action')).toBeInTheDocument();
    expect(screen.getByText('Fantasy')).toBeInTheDocument();
    expect(screen.getByText('Monsters')).toBeInTheDocument();

    expect(screen.getByText(/Ch\. 1/)).toBeInTheDocument();
    expect(screen.getByText('The Weakest Hunter')).toBeInTheDocument();
    expect(screen.getByText('Asura Scans')).toBeInTheDocument();

    expect(screen.getByText(/Ch\. 2/)).toBeInTheDocument();
    expect(screen.getByText('Flame Comics')).toBeInTheDocument();

    expect(screen.getByText('Oneshot')).toBeInTheDocument();
    expect(screen.getByText('Solo Team')).toBeInTheDocument();
  });

  it('shows "Add to Library" when not in library, adds as reading, reveals status select and Remove button, and supports updating/removing', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue([]),
    });

    renderPage(client);

    const addButton = await screen.findByRole('button', {
      name: /add to library/i,
    });
    expect(screen.queryByRole('combobox', { name: /library status/i })).toBeNull();

    await user.click(addButton);

    expect(client.addToLibrary).toHaveBeenCalledWith({
      sourceId: 'mangadex',
      seriesId: 'series-1',
      title: 'Solo Leveling',
      coverUrl: sampleSeries.coverUrl,
      contentType: 'manhwa',
      status: 'reading',
    });

    const statusSelect = await screen.findByRole('combobox', {
      name: /library status/i,
    });
    expect(statusSelect).toHaveValue('reading');
    const removeButton = screen.getByRole('button', { name: /^remove$/i });
    expect(removeButton).toBeInTheDocument();

    await user.selectOptions(statusSelect, 'completed');
    expect(client.updateLibraryStatus).toHaveBeenCalledWith(
      'mangadex',
      'series-1',
      'completed',
    );
    expect(statusSelect).toHaveValue('completed');

    await user.click(removeButton);
    expect(client.removeFromLibrary).toHaveBeenCalledWith(
      'mangadex',
      'series-1',
    );
    expect(
      await screen.findByRole('button', { name: /add to library/i }),
    ).toBeInTheDocument();
  });

  it('shows "Start Reading" linking to first chapter when no progress exists', async () => {
    const client = createMockClient({
      getProgress: vi.fn().mockResolvedValue(null),
    });

    renderPage(client);

    const startLink = await screen.findByRole('link', {
      name: /start reading/i,
    });
    expect(startLink).toHaveAttribute('href', '/read/mangadex/series-1/ch-1');
  });

  it('shows "Continue Ch. X" linking to progress.chapterId and highlights the current chapter when progress exists', async () => {
    const progress: ReadingProgress = {
      sourceId: 'mangadex',
      seriesId: 'series-1',
      seriesTitle: 'Solo Leveling',
      coverUrl: sampleSeries.coverUrl,
      contentType: 'manhwa',
      chapterId: 'ch-2',
      chapterNumber: '2',
      pageIndex: 5,
      scrollRatio: 0.4,
      updatedAt: '2026-01-03T00:00:00.000Z',
    };
    const existingEntry: LibraryEntry = {
      sourceId: 'mangadex',
      seriesId: 'series-1',
      title: 'Solo Leveling',
      coverUrl: sampleSeries.coverUrl,
      contentType: 'manhwa',
      status: 'reading',
      addedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };
    const client = createMockClient({
      getProgress: vi.fn().mockResolvedValue(progress),
      listLibrary: vi.fn().mockResolvedValue([existingEntry]),
    });

    renderPage(client);

    const continueLink = await screen.findByRole('link', {
      name: /continue ch\. 2/i,
    });
    expect(continueLink).toHaveAttribute('href', '/read/mangadex/series-1/ch-2');

    // Current-progress badge appears on chapter 2 row
    const chapterList = screen.getByRole('list', { name: /chapters/i });
    const ch2Link = within(chapterList).getByRole('link', { name: /Ch\. 2/i });
    const ch2Row = ch2Link.closest('li')!;
    expect(within(ch2Row).getByText(/current/i)).toBeInTheDocument();
  });

  it('shows "Continue Reading" when progress exists for a oneshot chapter', async () => {
    const progress: ReadingProgress = {
      sourceId: 'mangadex',
      seriesId: 'series-1',
      seriesTitle: 'Solo Leveling',
      coverUrl: sampleSeries.coverUrl,
      contentType: 'manhwa',
      chapterId: 'ch-oneshot',
      chapterNumber: null,
      pageIndex: 2,
      scrollRatio: 0.2,
      updatedAt: '2026-01-03T00:00:00.000Z',
    };
    const client = createMockClient({
      getProgress: vi.fn().mockResolvedValue(progress),
    });

    renderPage(client);

    const continueLink = await screen.findByRole('link', {
      name: /continue reading/i,
    });
    expect(continueLink).toHaveAttribute(
      'href',
      '/read/mangadex/series-1/ch-oneshot',
    );
  });

  it('marks read chapters from listReadChapters and toggles via markChapterRead / unmarkChapterRead', async () => {
    const user = userEvent.setup();
    const readChapters: ReadChapter[] = [
      {
        sourceId: 'mangadex',
        seriesId: 'series-1',
        chapterId: 'ch-1',
        readAt: '2026-01-02T00:00:00.000Z',
      },
    ];
    const client = createMockClient({
      listReadChapters: vi.fn().mockResolvedValue(readChapters),
    });

    renderPage(client);

    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });

    const ch1Row = screen.getByRole('link', { name: /Ch\. 1/i }).closest('li')!;
    const ch2Row = screen.getByRole('link', { name: /Ch\. 2/i }).closest('li')!;

    const ch1Toggle = within(ch1Row).getByRole('button', {
      name: /mark ch\. 1 as unread/i,
    });
    const ch2Toggle = within(ch2Row).getByRole('button', {
      name: /mark ch\. 2 as read/i,
    });

    expect(ch1Toggle).toHaveAttribute('aria-pressed', 'true');
    expect(ch2Toggle).toHaveAttribute('aria-pressed', 'false');

    // Mark ch-2 as read
    await user.click(ch2Toggle);
    expect(client.markChapterRead).toHaveBeenCalledWith(
      'mangadex',
      'series-1',
      'ch-2',
    );
    expect(
      within(ch2Row).getByRole('button', { name: /mark ch\. 2 as unread/i }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Unmark ch-1 as read
    await user.click(ch1Toggle);
    expect(client.unmarkChapterRead).toHaveBeenCalledWith(
      'mangadex',
      'series-1',
      'ch-1',
    );
    expect(
      within(ch1Row).getByRole('button', { name: /mark ch\. 1 as read/i }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles chapter sort order between ascending and descending', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      getChapters: vi.fn().mockResolvedValue({
        chapters: sampleChapters.slice(0, 2),
        total: 2,
      }),
    });

    renderPage(client);

    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });

    const list = screen.getByRole('list', { name: /chapters/i });
    const initialItems = within(list).getAllByRole('listitem');
    expect(within(initialItems[0]).getByText(/Ch\. 1/)).toBeInTheDocument();
    expect(within(initialItems[1]).getByText(/Ch\. 2/)).toBeInTheDocument();

    const sortButton = screen.getByRole('button', { name: /sort/i });
    await user.click(sortButton);

    const reversedItems = within(list).getAllByRole('listitem');
    expect(within(reversedItems[0]).getByText(/Ch\. 2/)).toBeInTheDocument();
    expect(within(reversedItems[1]).getByText(/Ch\. 1/)).toBeInTheDocument();
  });

  it('shows empty-chapters state with hint to change preferred language in Settings', async () => {
    const client = createMockClient({
      getChapters: vi.fn().mockResolvedValue({ chapters: [], total: 0 }),
    });

    renderPage(client);

    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });
    expect(screen.getByText(/no chapters available/i)).toBeInTheDocument();
    expect(screen.getByText(/settings/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start reading/i })).toBeNull();
  });

  it('paginates chapters with a Load more chapters button when total exceeds loaded chapters', async () => {
    const user = userEvent.setup();
    const extraChapter: ChapterSummary = {
      id: 'ch-3',
      sourceId: 'mangadex',
      seriesId: 'series-1',
      chapterNumber: '3',
      volume: '1',
      title: 'The System',
      language: 'en',
      scanlationGroup: 'Flame Scans',
      publishedAt: '2024-01-22T00:00:00.000Z',
      pageCount: 25,
    };

    const getChapters = vi
      .fn()
      .mockResolvedValueOnce({ chapters: sampleChapters.slice(0, 2), total: 3 })
      .mockResolvedValueOnce({ chapters: [extraChapter], total: 3 });

    const client = createMockClient({ getChapters });
    renderPage(client);

    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });
    const loadMoreBtn = screen.getByRole('button', {
      name: /load more chapters/i,
    });
    await user.click(loadMoreBtn);

    expect(getChapters).toHaveBeenLastCalledWith('mangadex', 'series-1', {
      lang: 'en',
      order: 'asc',
      offset: 2,
      limit: 100,
    });
    expect(await screen.findByText(/The System/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /load more chapters/i }),
    ).toBeNull();
  });

  it('badges external 0-page chapters and filters them when toggling Hide external', async () => {
    const user = userEvent.setup();
    const externalChapter: ChapterSummary = {
      id: 'ch-ext',
      sourceId: 'mangadex',
      seriesId: 'series-1',
      chapterNumber: '5',
      volume: '1',
      title: 'Official Release',
      language: 'en',
      scanlationGroup: null,
      publishedAt: '2024-02-01T00:00:00.000Z',
      pageCount: 0,
    };

    const client = createMockClient({
      getChapters: vi.fn().mockResolvedValue({
        chapters: [...sampleChapters.slice(0, 2), externalChapter],
        total: 3,
      }),
    });

    renderPage(client);
    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });

    const list = screen.getByRole('list', { name: /chapters/i });
    const extRow = within(list).getByRole('link', { name: /Official Release/i }).closest('li')!;
    expect(within(extRow).getByText(/^external$/i)).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /hide external/i });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(within(list).queryByText(/Official Release/i)).toBeNull();
    expect(within(list).getByText(/Ch\. 1/)).toBeInTheDocument();
    expect(within(list).getByText(/Ch\. 2/)).toBeInTheDocument();
  });
});
