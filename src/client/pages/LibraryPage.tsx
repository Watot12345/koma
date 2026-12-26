import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type {
  LibraryEntry,
  LibraryStatus,
  ReadingProgress,
  SeriesSummary,
} from '../../shared/types';
import { apiClient, type ApiClient } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';
import { SeriesCard } from '../components/SeriesCard';

export interface LibraryPageProps {
  client?: ApiClient;
}

type StatusFilter = 'all' | LibraryStatus;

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

  const filteredEntries =
    activeTab === 'all'
      ? entries
      : entries.filter((entry) => entry.status === activeTab);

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
              <div className="series-grid continue-strip">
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
              <div className="series-grid">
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
