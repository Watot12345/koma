import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterSummary,
  type LibraryEntry,
  type LibraryStatus,
  type ReadChapter,
  type ReadingProgress,
  type SeriesDetail,
} from '../../shared/types';
import { apiClient, type ApiClient } from '../api/client';

export interface SeriesDetailPageProps {
  client?: ApiClient;
  prefsRevision?: number;
}

type ChapterSortOrder = 'asc' | 'desc';

const LIBRARY_STATUS_OPTIONS: readonly {
  value: LibraryStatus;
  label: string;
}[] = [
  { value: 'reading', label: 'Reading' },
  { value: 'plan_to_read', label: 'Plan to Read' },
  { value: 'completed', label: 'Completed' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'dropped', label: 'Dropped' },
];

function formatChapterLabel(chapter: Pick<ChapterSummary, 'chapterNumber'>): string {
  return chapter.chapterNumber !== null
    ? `Ch. ${chapter.chapterNumber}`
    : 'Oneshot';
}

function parseChapterSortValue(chapterNumber: string | null): number | null {
  if (chapterNumber === null) return null;
  const parsed = Number(chapterNumber);
  return Number.isFinite(parsed) ? parsed : null;
}

function sortChapters(
  chapters: readonly ChapterSummary[],
  order: ChapterSortOrder,
): ChapterSummary[] {
  const indexed = chapters.map((chapter, index) => ({ chapter, index }));
  indexed.sort((a, b) => {
    const aNum = parseChapterSortValue(a.chapter.chapterNumber);
    const bNum = parseChapterSortValue(b.chapter.chapterNumber);

    let cmp = 0;
    if (aNum !== null && bNum !== null) {
      cmp = aNum - bNum;
    } else if (aNum !== null) {
      cmp = -1;
    } else if (bNum !== null) {
      cmp = 1;
    } else {
      cmp = a.index - b.index;
    }

    if (cmp === 0) {
      cmp = a.index - b.index;
    }

    return order === 'asc' ? cmp : -cmp;
  });

  return indexed.map((item) => item.chapter);
}

function formatPublishedDate(publishedAt: string | null): string | null {
  if (!publishedAt) return null;
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function SeriesDetailPage({
  client = apiClient,
  prefsRevision = 0,
}: SeriesDetailPageProps) {
  const { sourceId, seriesId } = useParams<{
    sourceId: string;
    seriesId: string;
  }>();

  const [series, setSeries] = useState<SeriesDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [totalChapters, setTotalChapters] = useState(0);
  const [loadingMoreChapters, setLoadingMoreChapters] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState(
    DEFAULT_READER_PREFERENCES.preferredLanguage,
  );
  const [libraryEntry, setLibraryEntry] = useState<LibraryEntry | null>(null);
  const [progress, setProgress] = useState<ReadingProgress | null>(null);
  const [readChapterIds, setReadChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [sortOrder, setSortOrder] = useState<ChapterSortOrder>('asc');
  const [hideExternal, setHideExternal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [pendingChapterIds, setPendingChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  const handleRetry = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!sourceId || !seriesId) {
      setError('Missing series identifier.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setActionError(null);
    setStatusAnnouncement('Loading series details…');

    async function loadData(srcId: string, serId: string) {
      try {
        const [
          seriesDetail,
          libraryList,
          progressData,
          readList,
          prefs,
        ] = await Promise.all([
          client.getSeries(srcId, serId),
          client.listLibrary().catch(() => [] as LibraryEntry[]),
          client.getProgress(srcId, serId).catch(() => null),
          client.listReadChapters(srcId, serId).catch(() => [] as ReadChapter[]),
          client.getPreferences().catch(() => DEFAULT_READER_PREFERENCES),
        ]);

        const chaptersResult = await client.getChapters(srcId, serId, {
          lang: prefs.preferredLanguage,
          order: 'asc',
        });

        if (cancelled) return;

        const matchingEntry =
          libraryList.find(
            (entry) => entry.sourceId === srcId && entry.seriesId === serId,
          ) ?? null;

        setSeries(seriesDetail);
        setChapters(chaptersResult.chapters);
        setTotalChapters(chaptersResult.total);
        setPreferredLanguage(prefs.preferredLanguage);
        setLibraryEntry(matchingEntry);
        setProgress(progressData);
        setReadChapterIds(new Set(readList.map((item) => item.chapterId)));
        setLoading(false);
        setStatusAnnouncement('');
      } catch (err: unknown) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load series details.',
        );
        setLoading(false);
        setStatusAnnouncement('');
      }
    }

    void loadData(sourceId, seriesId);

    return () => {
      cancelled = true;
    };
  }, [client, sourceId, seriesId, reloadToken, prefsRevision]);

  const handleLoadMoreChapters = useCallback(async () => {
    if (!sourceId || !seriesId || loadingMoreChapters) return;
    setLoadingMoreChapters(true);
    setActionError(null);
    try {
      const next = await client.getChapters(sourceId, seriesId, {
        lang: preferredLanguage,
        order: 'asc',
        offset: chapters.length,
        limit: 100,
      });
      setChapters((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const uniqueNext = next.chapters.filter((c) => !seen.has(c.id));
        return [...prev, ...uniqueNext];
      });
      setTotalChapters(next.total);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to load more chapters.',
      );
    } finally {
      setLoadingMoreChapters(false);
    }
  }, [
    client,
    sourceId,
    seriesId,
    preferredLanguage,
    chapters.length,
    loadingMoreChapters,
  ]);

  const externalCount = useMemo(
    () => chapters.filter((ch) => ch.pageCount === 0).length,
    [chapters],
  );

  const visibleChapters = useMemo(
    () =>
      hideExternal
        ? chapters.filter((ch) => ch.pageCount > 0)
        : chapters,
    [chapters, hideExternal],
  );

  const sortedChapters = useMemo(
    () => sortChapters(visibleChapters, sortOrder),
    [visibleChapters, sortOrder],
  );

  const firstChapter = useMemo(
    () => sortChapters(chapters, 'asc')[0] ?? null,
    [chapters],
  );

  const handleAddToLibrary = async () => {
    if (!series || !sourceId || !seriesId || libraryBusy) return;
    setLibraryBusy(true);
    setActionError(null);
    try {
      const added = await client.addToLibrary({
        sourceId,
        seriesId,
        title: series.title,
        coverUrl: series.coverUrl,
        contentType: series.contentType,
        status: 'reading',
      });
      setLibraryEntry(added);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to add series to library.',
      );
    } finally {
      setLibraryBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: LibraryStatus) => {
    if (!sourceId || !seriesId || !libraryEntry || libraryBusy) return;
    setLibraryBusy(true);
    setActionError(null);
    try {
      const updated = await client.updateLibraryStatus(
        sourceId,
        seriesId,
        nextStatus,
      );
      setLibraryEntry(updated);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update library status.',
      );
    } finally {
      setLibraryBusy(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (!sourceId || !seriesId || !libraryEntry || libraryBusy) return;
    setLibraryBusy(true);
    setActionError(null);
    try {
      await client.removeFromLibrary(sourceId, seriesId);
      setLibraryEntry(null);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to remove series from library.',
      );
    } finally {
      setLibraryBusy(false);
    }
  };

  const handleToggleChapterRead = async (chapterId: string) => {
    if (!sourceId || !seriesId || pendingChapterIds.has(chapterId)) return;

    const currentlyRead = readChapterIds.has(chapterId);
    setActionError(null);
    setPendingChapterIds((prev) => {
      const next = new Set(prev);
      next.add(chapterId);
      return next;
    });

    try {
      if (currentlyRead) {
        await client.unmarkChapterRead(sourceId, seriesId, chapterId);
        setReadChapterIds((prev) => {
          const next = new Set(prev);
          next.delete(chapterId);
          return next;
        });
      } else {
        await client.markChapterRead(sourceId, seriesId, chapterId);
        setReadChapterIds((prev) => {
          const next = new Set(prev);
          next.add(chapterId);
          return next;
        });
      }
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to update chapter read state.',
      );
    } finally {
      setPendingChapterIds((prev) => {
        const next = new Set(prev);
        next.delete(chapterId);
        return next;
      });
    }
  };

  const primaryCta = useMemo(() => {
    if (!sourceId || !seriesId) return null;
    if (progress) {
      const label =
        progress.chapterNumber !== null
          ? `Continue Ch. ${progress.chapterNumber}`
          : 'Continue Reading';
      return {
        label,
        to: `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(progress.chapterId)}`,
      };
    }
    if (firstChapter) {
      return {
        label: 'Start Reading',
        to: `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(firstChapter.id)}`,
      };
    }
    return null;
  }, [sourceId, seriesId, progress, firstChapter]);

  return (
    <div className="page-stack">
      <p className="sr-only" role="status">
        {statusAnnouncement}
      </p>

      {loading && (
        <section
          className="series-hero skeleton"
          aria-busy="true"
          aria-hidden="true"
          inert={true}
        >
          <div className="series-hero__media">
            <div className="skeleton-block series-hero__cover" />
          </div>
          <div className="series-hero__info">
            <h1 className="series-hero__title">Loading series title</h1>
            <p className="series-hero__synopsis">
              Loading series description and metadata…
            </p>
          </div>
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

      {!loading && !error && series && sourceId && seriesId && (
        <>
          <section className="series-hero">
            <div className="series-hero__media">
              {series.coverUrl ? (
                <img
                  src={series.coverUrl}
                  alt={series.title}
                  className="series-hero__cover"
                  fetchPriority="high"
                  decoding="async"
                />
              ) : (
                <div
                  className="series-hero__cover-placeholder"
                  aria-hidden="true"
                >
                  {series.title.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>

            <div className="series-hero__info">
              <div className="series-hero__badges">
                <span className={`badge badge--${series.contentType}`}>
                  {series.contentType}
                </span>
                {series.status && (
                  <span className="badge series-hero__meta-badge">
                    {series.status}
                  </span>
                )}
                {series.year !== null && (
                  <span className="badge series-hero__meta-badge tabular-nums">
                    {series.year}
                  </span>
                )}
              </div>

              <h1 className="series-hero__title">{series.title}</h1>

              {(series.authors.length > 0 || series.artists.length > 0) && (
                <dl className="series-hero__credits">
                  {series.authors.length > 0 && (
                    <div className="series-hero__credit-row">
                      <dt>Author</dt>
                      <dd>{series.authors.join(', ')}</dd>
                    </div>
                  )}
                  {series.artists.length > 0 && (
                    <div className="series-hero__credit-row">
                      <dt>Artist</dt>
                      <dd>{series.artists.join(', ')}</dd>
                    </div>
                  )}
                </dl>
              )}

              {series.tags.length > 0 && (
                <ul className="series-hero__tags" aria-label="Tags">
                  {series.tags.map((tag) => (
                    <li key={tag} className="series-hero__tag">
                      {tag}
                    </li>
                  ))}
                </ul>
              )}

              <p className="series-hero__synopsis">
                {series.description.trim().length > 0
                  ? series.description
                  : 'No synopsis available.'}
              </p>

              <div className="series-hero__actions">
                {primaryCta && (
                  <Link to={primaryCta.to} className="btn btn-primary">
                    {primaryCta.label}
                  </Link>
                )}

                {libraryEntry === null ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={libraryBusy}
                    onClick={() => void handleAddToLibrary()}
                  >
                    Add to Library
                  </button>
                ) : (
                  <div className="series-hero__library-controls">
                    <select
                      className="select-input"
                      aria-label="Library status"
                      value={libraryEntry.status}
                      disabled={libraryBusy}
                      onChange={(event) =>
                        void handleStatusChange(
                          event.target.value as LibraryStatus,
                        )
                      }
                    >
                      {LIBRARY_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn"
                      disabled={libraryBusy}
                      onClick={() => void handleRemoveFromLibrary()}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {actionError && (
                <p className="settings-error" role="alert">
                  {actionError}
                </p>
              )}
            </div>
          </section>

          <section className="page-section" aria-labelledby="chapters-heading">
            <div className="section-header">
              <h2 id="chapters-heading" className="section-title tabular-nums">
                Chapters ({chapters.length})
              </h2>
              <div className="chapter-controls">
                {externalCount > 0 && (
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={hideExternal}
                    onClick={() => setHideExternal((prev) => !prev)}
                  >
                    Hide external ({externalCount})
                  </button>
                )}
                {chapters.length > 1 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                    }
                  >
                    {sortOrder === 'asc'
                      ? 'Sort: Ascending'
                      : 'Sort: Descending'}
                  </button>
                )}
              </div>
            </div>

            {sortedChapters.length === 0 ? (
              <div className="empty-inline">
                <p>
                  No chapters available for language{' '}
                  <strong>{preferredLanguage}</strong>.
                </p>
                <p>
                  Try changing your preferred language in Settings to see
                  chapters in another language.
                </p>
              </div>
            ) : (
              <>
                <ul className="chapter-list" aria-label="Chapters">
                  {sortedChapters.map((chapter) => {
                    const isRead = readChapterIds.has(chapter.id);
                    const isCurrent = progress?.chapterId === chapter.id;
                    const isPending = pendingChapterIds.has(chapter.id);
                    const chapterLabel = formatChapterLabel(chapter);
                    const publishedDate = formatPublishedDate(chapter.publishedAt);
                    const readHref = `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapter.id)}`;

                    return (
                      <li
                        key={chapter.id}
                        className={
                          isRead
                            ? 'chapter-row chapter-row--read'
                            : 'chapter-row'
                        }
                        data-read={isRead ? 'true' : 'false'}
                      >
                        <Link to={readHref} className="chapter-row__link">
                          <div className="chapter-row__primary">
                            <span className="chapter-row__number tabular-nums">
                              {chapterLabel}
                            </span>
                            {chapter.title && (
                              <span className="chapter-row__title">
                                {chapter.title}
                              </span>
                            )}
                            {isCurrent && (
                              <span className="badge chapter-row__current">
                                Current
                              </span>
                            )}
                            {chapter.pageCount === 0 && (
                              <span className="badge series-hero__meta-badge">
                                External
                              </span>
                            )}
                          </div>
                          <div className="chapter-row__meta">
                            {chapter.volume && (
                              <span className="tabular-nums">
                                Vol. {chapter.volume}
                              </span>
                            )}
                            {chapter.scanlationGroup && (
                              <span>{chapter.scanlationGroup}</span>
                            )}
                            {publishedDate && <span>{publishedDate}</span>}
                          </div>
                        </Link>

                        <button
                          type="button"
                          className={
                            isRead
                              ? 'btn btn-ghost chapter-row__toggle chapter-row__toggle--read'
                              : 'btn btn-ghost chapter-row__toggle'
                          }
                          aria-pressed={isRead}
                          aria-label={
                            isRead
                              ? `Mark ${chapterLabel} as unread`
                              : `Mark ${chapterLabel} as read`
                          }
                          disabled={isPending}
                          onClick={() => void handleToggleChapterRead(chapter.id)}
                        >
                          {isRead ? 'Read' : 'Mark read'}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {chapters.length < totalChapters && (
                  <div className="pagination-row">
                    <button
                      type="button"
                      className="btn"
                      disabled={loadingMoreChapters}
                      onClick={() => void handleLoadMoreChapters()}
                    >
                      {loadingMoreChapters
                        ? 'Loading…'
                        : `Load more chapters (${chapters.length} / ${totalChapters})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
