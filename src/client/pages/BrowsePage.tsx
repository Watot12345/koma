import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_READER_PREFERENCES,
  type ContentRating,
  type ContentType,
  type SearchParams,
  type SeriesSummary,
  type SourceInfo,
} from '../../shared/types';
import { ApiError, apiClient, type ApiClient } from '../api/client';
import { SeriesCard } from '../components/SeriesCard';
import { ViewModeToggle } from '../components/ViewModeToggle';
import { useViewMode } from '../hooks/useViewMode';

export interface BrowsePageProps {
  client?: ApiClient;
  prefsRevision?: number;
}

type ContentTypeFilter = 'all' | 'manhwa' | 'manga';

const CONTENT_TYPE_FILTERS: readonly {
  value: ContentTypeFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'manhwa', label: 'Manhwa' },
  { value: 'manga', label: 'Manga' },
];

const PAGE_LIMIT = 24;
const SKELETON_CARD_COUNT = 8;

interface BrowseError {
  message: string;
  isRateLimit: boolean;
  retryAfterSec?: number;
}

export function BrowsePage({
  client = apiClient,
  prefsRevision = 0,
}: BrowsePageProps) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [activeSourceId, setActiveSourceId] = useState<string>('');
  const [contentRatings, setContentRatings] = useState<ContentRating[]>(
    DEFAULT_READER_PREFERENCES.contentRatings,
  );
  const [initialized, setInitialized] = useState(false);

  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [contentType, setContentType] = useState<ContentTypeFilter>('all');
  const [viewMode, setViewMode] = useViewMode();

  const [items, setItems] = useState<SeriesSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<BrowseError | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [retryToken, setRetryToken] = useState(0);
  const [failedMode, setFailedMode] = useState<'initial' | 'load-more' | null>(
    null,
  );

  // Load sources and content-rating preferences on mount and when Settings change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStatusAnnouncement('Loading sources…');

    Promise.all([
      client.listSources(),
      client
        .getPreferences()
        .catch(() => DEFAULT_READER_PREFERENCES),
    ])
      .then(([sourceList, prefs]) => {
        if (cancelled) return;
        setSources(sourceList);
        setContentRatings(prefs.contentRatings);
        if (sourceList.length > 0) {
          setActiveSourceId((prev) =>
            prev && sourceList.some((s) => s.id === prev)
              ? prev
              : sourceList[0].id,
          );
        } else {
          setLoading(false);
          setStatusAnnouncement('');
        }
        setInitialized(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError({
          message:
            err instanceof Error ? err.message : 'Failed to load sources.',
          isRateLimit: false,
        });
        setLoading(false);
        setStatusAnnouncement('');
        setInitialized(true);
      });

    return () => {
      cancelled = true;
    };
  }, [client, prefsRevision]);

  const buildSearchParams = useCallback(
    (nextOffset: number): SearchParams => {
      const params: SearchParams = {
        contentRatings,
        offset: nextOffset,
        limit: PAGE_LIMIT,
      };
      const trimmed = submittedQuery.trim();
      if (trimmed.length > 0) {
        params.q = trimmed;
      }
      if (contentType !== 'all') {
        params.contentType = contentType as ContentType;
      }
      return params;
    },
    [contentRatings, submittedQuery, contentType],
  );

  // Fetch search results whenever active source, query, filter, or retry changes.
  useEffect(() => {
    if (!initialized || !activeSourceId) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setStatusAnnouncement('Searching series…');

    client
      .searchSeries(activeSourceId, buildSearchParams(0))
      .then((result) => {
        if (cancelled) return;
        setError(null);
        setFailedMode(null);
        setItems(result.items);
        setTotal(result.total);
        setOffset(result.offset + result.items.length);
        setLoading(false);
        setStatusAnnouncement('');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 429) {
          setError({
            message: err.retryAfterSec
              ? `Rate limit reached. Please wait about ${err.retryAfterSec} seconds and try again.`
              : 'Rate limit reached. Please wait a moment and try again.',
            isRateLimit: true,
            retryAfterSec: err.retryAfterSec,
          });
        } else {
          setError({
            message:
              err instanceof Error
                ? err.message
                : 'Failed to load series from source.',
            isRateLimit: false,
          });
        }
        setFailedMode('initial');
        setLoading(false);
        setStatusAnnouncement('');
      });

    return () => {
      cancelled = true;
    };
  }, [client, initialized, activeSourceId, buildSearchParams, retryToken]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(queryInput);
  };

  const handleLoadMore = useCallback(async () => {
    if (!activeSourceId || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    setFailedMode(null);
    try {
      const result = await client.searchSeries(
        activeSourceId,
        buildSearchParams(offset),
      );
      setItems((prev) => [...prev, ...result.items]);
      setTotal(result.total);
      setOffset(result.offset + result.items.length);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setError({
          message: err.retryAfterSec
            ? `Rate limit reached. Please wait about ${err.retryAfterSec} seconds and try again.`
            : 'Rate limit reached. Please wait a moment and try again.',
          isRateLimit: true,
          retryAfterSec: err.retryAfterSec,
        });
      } else {
        setError({
          message:
            err instanceof Error
              ? err.message
              : 'Failed to load more series.',
          isRateLimit: false,
        });
      }
      setFailedMode('load-more');
    } finally {
      setLoadingMore(false);
    }
  }, [activeSourceId, loadingMore, client, buildSearchParams, offset]);

  const handleRetry = () => {
    if (failedMode === 'load-more') {
      void handleLoadMore();
      return;
    }
    setRetryToken((n) => n + 1);
  };

  const hasMore = items.length < total;

  return (
    <div className="page-stack">
      <h1 className="sr-only">Browse Series</h1>
      <p className="sr-only" role="status">
        {statusAnnouncement}
      </p>

      <section className="browse-controls" aria-label="Search and filter">
        <form className="search-form" role="search" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            className="search-input"
            aria-label="Search manga and manhwa"
            placeholder="Search manga & manhwa…"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            Search
          </button>
        </form>

        <div className="browse-filters">
          <div className="filter-pills" role="group" aria-label="Content type">
            {CONTENT_TYPE_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                className="pill"
                aria-pressed={contentType === filter.value}
                onClick={() => setContentType(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <ViewModeToggle value={viewMode} onChange={setViewMode} />

          {sources.length > 1 && (
            <label className="source-select-label">
              <span className="sr-only">Source</span>
              <select
                className="select-input"
                aria-label="Source"
                value={activeSourceId}
                onChange={(event) => setActiveSourceId(event.target.value)}
              >
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>

      {error && (
        <section className="status-banner status-banner--error" role="alert">
          <p>{error.message}</p>
          <button type="button" className="btn" onClick={handleRetry}>
            Retry
          </button>
        </section>
      )}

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
                <p className="series-card__subtitle">Loading metadata</p>
              </div>
            </article>
          ))}
        </section>
      )}

      {!loading && !error && items.length === 0 && (
        <section className="empty-inline">
          <p>No series found. Try a different search or filter.</p>
        </section>
      )}

      {!loading && items.length > 0 && (
        <>
          <section
            className={
              viewMode === 'grid'
                ? 'series-grid'
                : `series-grid series-grid--${viewMode}`
            }
            data-view-mode={viewMode}
            aria-label="Browse results"
          >
            {items.map((series, index) => (
              <SeriesCard
                key={`${series.sourceId}:${series.id}`}
                series={series}
                isPriority={index < 2}
                subtitle={series.year ? String(series.year) : undefined}
                to={`/series/${encodeURIComponent(series.sourceId)}/${encodeURIComponent(series.id)}`}
              />
            ))}
          </section>

          {hasMore && (
            <div className="load-more-row">
              <button
                type="button"
                className="btn"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
