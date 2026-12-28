import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterSummary,
  type LibraryEntry,
  type LibraryStatus,
  type ReadingProgress,
  type SeriesSummary,
} from '../../shared/types';
import { apiClient, type ApiClient } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';
import { SeriesCard } from '../components/SeriesCard';
import { ViewModeToggle } from '../components/ViewModeToggle';
import { useViewMode } from '../hooks/useViewMode';

export interface LibraryPageProps {
  client?: ApiClient;
}

type StatusFilter = 'all' | LibraryStatus;
type SortOption = 'updated' | 'title' | 'added';

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

const STATUS_TABS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'reading', label: 'Reading' },
  { value: 'plan_to_read', label: 'Plan to Read' },
  { value: 'completed', label: 'Completed' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'dropped', label: 'Dropped' },
];

const SKELETON_CARD_COUNT = 6;

function entryToSeriesSummary(entry: LibraryEntry): SeriesSummary {
  return {
    sourceId: entry.sourceId,
    id: entry.seriesId,
    title: entry.title,
    coverUrl: entry.coverUrl,
    status: entry.status,
    contentType: entry.contentType,
    tags: [],
    year: null,
  };
}

function progressToSeriesSummary(item: ReadingProgress): SeriesSummary {
  return {
    sourceId: item.sourceId,
    id: item.seriesId,
    title: item.seriesTitle,
    coverUrl: item.coverUrl,
    status: 'reading',
    contentType: item.contentType,
    tags: [],
    year: null,
  };
}

function formatProgressSubtitle(item: ReadingProgress): string {
  const pageText = `Page ${item.pageIndex + 1}`;
  if (item.chapterNumber) {
    return `Ch. ${item.chapterNumber} · ${pageText}`;
  }
  return pageText;
}

export function LibraryPage({ client = apiClient }: LibraryPageProps) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [progress, setProgress] = useState<ReadingProgress[]>([]);
  const [activeTab, setActiveTab] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updates, setUpdates] = useState<
    { entry: LibraryEntry; chapter: ChapterSummary }[]
  >([]);
  const [updatesStatus, setUpdatesStatus] = useState<string | null>(null);
  const [viewMode, setViewMode] = useViewMode();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  const handleRetry = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStatusAnnouncement('Loading library…');

    Promise.all([client.listLibrary(), client.listProgress()])
      .then(([libraryEntries, progressItems]) => {
        if (cancelled) return;
        setEntries(libraryEntries);
        setProgress(progressItems);
        setLoading(false);
        setStatusAnnouncement('');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load your library.',
        );
        setLoading(false);
        setStatusAnnouncement('');
      });

    return () => {
      cancelled = true;
    };
  }, [client, reloadToken]);

  const handleCheckUpdates = useCallback(async () => {
    const readingEntries = entries.filter((entry) => entry.status === 'reading');
    if (readingEntries.length === 0) {
      setUpdates([]);
      setUpdatesStatus('No series currently marked as Reading.');
      return;
    }

    setCheckingUpdates(true);
    setUpdatesStatus('Checking for new chapters…');

    try {
      const prefs = await client
        .getPreferences()
        .catch(() => DEFAULT_READER_PREFERENCES);
      const progressByKey = new Map<string, ReadingProgress>();
      for (const item of progress) {
        progressByKey.set(`${item.sourceId}:${item.seriesId}`, item);
      }

      const found: { entry: LibraryEntry; chapter: ChapterSummary }[] = [];

      for (const entry of readingEntries) {
        try {
          const [chaptersResult, readList] = await Promise.all([
            client.getChapters(entry.sourceId, entry.seriesId, {
              lang: prefs.preferredLanguage,
              order: 'desc',
              limit: 5,
            }),
            client
              .listReadChapters(entry.sourceId, entry.seriesId)
              .catch(() => []),
          ]);
          const readIds = new Set(readList.map((item) => item.chapterId));
          const saved = progressByKey.get(`${entry.sourceId}:${entry.seriesId}`);
          const latestUnread = chaptersResult.chapters.find(
            (ch) =>
              ch.pageCount > 0 &&
              !readIds.has(ch.id) &&
              ch.id !== saved?.chapterId,
          );
          if (latestUnread) {
            found.push({ entry, chapter: latestUnread });
          }
        } catch {
          // Skip transient errors for individual series
        }
      }

      setUpdates(found);
      setUpdatesStatus(
        found.length > 0
          ? `Found ${found.length} series with new chapters.`
          : 'All caught up — no new chapters.',
      );
    } finally {
      setCheckingUpdates(false);
    }
  }, [client, entries, progress]);

  const handleExportBackup = useCallback(() => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      library: entries,
      progress,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'koma-backup.json';
    link.click();
    URL.revokeObjectURL(url);
  }, [entries, progress]);

  const handleImportBackup = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      try {
        const text = await readFileText(file);
        const parsed = JSON.parse(text) as {
          library?: unknown;
          progress?: unknown;
        };
        const importedLibrary = Array.isArray(parsed.library)
          ? (parsed.library as LibraryEntry[])
          : null;
        const importedProgress = Array.isArray(parsed.progress)
          ? (parsed.progress as ReadingProgress[])
          : null;

        if (!importedLibrary && !importedProgress) {
          setBackupStatus('Invalid backup file: expected library or progress arrays.');
          return;
        }

        let libraryCount = 0;
        let progressCount = 0;

        if (importedLibrary) {
          for (const entry of importedLibrary) {
            await client.addToLibrary({
              sourceId: entry.sourceId,
              seriesId: entry.seriesId,
              title: entry.title,
              coverUrl: entry.coverUrl ?? null,
              contentType: entry.contentType,
              status: entry.status,
            });
            libraryCount += 1;
          }
        }

        if (importedProgress) {
          for (const item of importedProgress) {
            await client.saveProgress(item.sourceId, item.seriesId, {
              seriesTitle: item.seriesTitle,
              coverUrl: item.coverUrl ?? null,
              contentType: item.contentType,
              chapterId: item.chapterId,
              chapterNumber: item.chapterNumber ?? null,
              pageIndex: item.pageIndex,
              scrollRatio: item.scrollRatio,
            });
            progressCount += 1;
          }
        }

        setBackupStatus(
          `Imported ${libraryCount} library entries and ${progressCount} progress items.`,
        );
        setReloadToken((n) => n + 1);
      } catch (err: unknown) {
        setBackupStatus(
          err instanceof Error ? `Import failed: ${err.message}` : 'Import failed.',
        );
      }
    },
    [client],
  );

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = entries.filter((entry) => {
      if (activeTab !== 'all' && entry.status !== activeTab) {
        return false;
      }
      if (query && !entry.title.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });

    if (sortBy === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === 'added') {
      return [...list].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    }
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [entries, activeTab, searchQuery, sortBy]);

  const isEmpty = !loading && !error && entries.length === 0 && progress.length === 0;

  return (
    <div className="page-stack">
      <p className="sr-only" role="status">
        {statusAnnouncement}
      </p>

      {loading && (
        <section
          className="series-grid skeleton"
          aria-busy="true"
          aria-hidden="true"
          inert={true}
        >
          {Array.from({ length: SKELETON_CARD_COUNT }, (_, idx) => (
            <article key={idx} className="card series-card">
              <div className="series-card__media">
                <div className="skeleton-block series-card__cover" />
              </div>
              <div className="series-card__body">
                <h3 className="series-card__title">Loading series</h3>
                <p className="series-card__subtitle">Loading status</p>
              </div>
            </article>
          ))}
        </section>
      )}

      {!loading && error && (
        <section className="status-banner status-banner--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn" onClick={handleRetry}>
            Retry
          </button>
        </section>
      )}

      {isEmpty && (
        <section className="empty-state">
          <BrandLogo variant="wordmark" size={40} />
          <h1 className="empty-state__title">Your library is empty</h1>
          <p className="empty-state__description">
            Discover manga and manhwa to start building your reading list.
          </p>
          <Link to="/browse" className="btn btn-primary">
            Browse Series
          </Link>
        </section>
      )}

      {!loading && !error && !isEmpty && (
        <>
          <h1 className="sr-only">Koma Library</h1>
          {progress.length > 0 && (
            <section className="page-section" aria-labelledby="continue-heading">
              <div className="section-header">
                <h2 id="continue-heading" className="section-title">
                  Continue Reading
                </h2>
              </div>
              <div
                className="series-grid continue-strip"
                role="region"
                aria-label="Continue reading carousel"
                tabIndex={0}
              >
                {progress.map((item, index) => (
                  <SeriesCard
                    key={`${item.sourceId}:${item.seriesId}`}
                    series={progressToSeriesSummary(item)}
                    isPriority={index < 2}
                    subtitle={formatProgressSubtitle(item)}
                    progressRatio={item.scrollRatio}
                    to={`/read/${encodeURIComponent(item.sourceId)}/${encodeURIComponent(item.seriesId)}/${encodeURIComponent(item.chapterId)}`}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="page-section" aria-labelledby="library-heading">
            <div className="section-header">
              <h2 id="library-heading" className="section-title">
                Library
              </h2>
              <div
                className="filter-pills"
                role="tablist"
                aria-label="Filter library by status"
              >
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    className="pill"
                    aria-selected={activeTab === tab.value}
                    onClick={() => setActiveTab(tab.value)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {entries.length > 0 && (
              <div className="library-toolbar">
                <input
                  type="search"
                  className="search-input"
                  placeholder="Filter library…"
                  aria-label="Filter library"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
                <select
                  className="select-input"
                  aria-label="Sort library"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as SortOption)}
                >
                  <option value="updated">Recently Updated</option>
                  <option value="title">Title A–Z</option>
                  <option value="added">Recently Added</option>
                </select>
                <ViewModeToggle value={viewMode} onChange={setViewMode} />
                <button
                  type="button"
                  className="btn"
                  disabled={checkingUpdates}
                  onClick={() => void handleCheckUpdates()}
                >
                  {checkingUpdates ? 'Checking…' : 'Check Updates'}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleExportBackup}
                >
                  Export Backup
                </button>
                <label className="btn library-import-btn">
                  Import Backup
                  <input
                    type="file"
                    className="sr-only"
                    accept="application/json"
                    aria-label="Import backup JSON"
                    onChange={(event) => void handleImportBackup(event)}
                  />
                </label>
              </div>
            )}

            {updatesStatus && (
              <p className="library-backup-status" role="status">
                {updatesStatus}
              </p>
            )}

            {updates.length > 0 && (
              <section className="page-section" aria-labelledby="updates-heading">
                <h3 id="updates-heading" className="section-title">
                  New Updates
                </h3>
                <ul className="updates-list">
                  {updates.map(({ entry, chapter }) => {
                    const chLabel = chapter.chapterNumber
                      ? `Ch. ${chapter.chapterNumber}`
                      : 'Oneshot';
                    return (
                      <li key={`${entry.sourceId}:${entry.seriesId}:${chapter.id}`}>
                        <Link
                          to={`/read/${encodeURIComponent(entry.sourceId)}/${encodeURIComponent(entry.seriesId)}/${encodeURIComponent(chapter.id)}`}
                          className="updates-item"
                        >
                          <span className="updates-item__title">{entry.title}</span>
                          <span className="badge">{chLabel}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {backupStatus && (
              <p className="library-backup-status" role="status">
                {backupStatus}
              </p>
            )}

            {filteredEntries.length === 0 ? (
              <div className="empty-inline">
                <p>No series in this category yet.</p>
                {entries.length === 0 && (
                  <Link to="/browse" className="btn btn-primary">
                    Browse Series
                  </Link>
                )}
              </div>
            ) : (
              <div
                className={
                  viewMode === 'grid'
                    ? 'series-grid'
                    : `series-grid series-grid--${viewMode}`
                }
                data-view-mode={viewMode}
              >
                {filteredEntries.map((entry, index) => (
                  <SeriesCard
                    key={`${entry.sourceId}:${entry.seriesId}`}
                    series={entryToSeriesSummary(entry)}
                    isPriority={progress.length === 0 && index < 2}
                    statusBadge={entry.status}
                    to={`/series/${encodeURIComponent(entry.sourceId)}/${encodeURIComponent(entry.seriesId)}`}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
