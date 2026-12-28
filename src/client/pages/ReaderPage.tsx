import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { resolveReaderSettings } from '../../shared/readerMode';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterPage,
  type ChapterSummary,
  type FitMode,
  type ReaderBackground,
  type ReaderPreferences,
  type ReadingDirection,
  type ReadingMode,
  type ReadingProgress,
  type SeriesDetail,
} from '../../shared/types';
import { ApiError, apiClient, type ApiClient } from '../api/client';
import { ModalDialog } from '../components/ModalDialog';
import { useIncognito } from '../hooks/useIncognito';
import { useScrollEnd } from '../hooks/useScrollEnd';
import { type ThemePreference, useTheme } from '../hooks/useTheme';
import '../styles/reader.css';

export interface ReaderPageProps {
  client?: ApiClient;
}

const READING_MODE_OPTIONS: readonly { value: ReadingMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'long-strip', label: 'Long Strip' },
  { value: 'single-page', label: 'Single Page' },
  { value: 'double-page', label: 'Double Page' },
];

const DIRECTION_OPTIONS: readonly { value: ReadingDirection; label: string }[] =
  [
    { value: 'auto', label: 'Auto' },
    { value: 'rtl', label: 'RTL' },
    { value: 'ltr', label: 'LTR' },
  ];

const FIT_MODE_OPTIONS: readonly { value: FitMode; label: string }[] = [
  { value: 'width', label: 'Fit Width' },
  { value: 'height', label: 'Fit Height' },
  { value: 'original', label: 'Original' },
];

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const READER_BG_OPTIONS: readonly {
  value: ReaderBackground;
  label: string;
}[] = [
  { value: 'default', label: 'Default' },
  { value: 'oled', label: 'OLED Black' },
  { value: 'sepia', label: 'Sepia' },
];

const AUTO_SCROLL_SPEED_KEY = 'koma-autoscroll-speed';
const READER_DIMMER_KEY = 'koma-reader-dimmer';
const READER_WARMTH_KEY = 'koma-reader-warmth';
const WAKE_LOCK_KEY = 'koma-wake-lock';

type SeriesReaderOverride = Partial<
  Pick<
    ReaderPreferences,
    'readingMode' | 'direction' | 'fitMode' | 'readerBackground' | 'maxWidthPx'
  >
>;

function getSeriesPrefsKey(sourceId: string, seriesId: string): string {
  return `koma-series-prefs:${sourceId}:${seriesId}`;
}

function readSeriesOverride(
  sourceId: string | undefined,
  seriesId: string | undefined,
): SeriesReaderOverride {
  if (!sourceId || !seriesId) return {};
  try {
    const raw = localStorage.getItem(getSeriesPrefsKey(sourceId, seriesId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as SeriesReaderOverride;
    }
    return {};
  } catch {
    return {};
  }
}

function writeSeriesOverride(
  sourceId: string,
  seriesId: string,
  override: SeriesReaderOverride,
): void {
  try {
    localStorage.setItem(
      getSeriesPrefsKey(sourceId, seriesId),
      JSON.stringify(override),
    );
  } catch {
    // Ignore storage errors
  }
}

function clearSeriesOverride(sourceId: string, seriesId: string): void {
  try {
    localStorage.removeItem(getSeriesPrefsKey(sourceId, seriesId));
  } catch {
    // Ignore storage errors
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage errors
  }
}

function readStoredNumber(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  } catch {
    return fallback;
  }
}

function writeStoredNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage errors
  }
}

function formatChapterLabel(
  chapter: Pick<ChapterSummary, 'chapterNumber'>,
): string {
  return chapter.chapterNumber !== null
    ? `Ch. ${chapter.chapterNumber}`
    : 'Oneshot';
}

function withRetryParam(url: string, retryCount: number): string {
  if (retryCount <= 0) {
    return url;
  }
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}retry=${retryCount}`;
}

function supportsScrollDrivenTimeline(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('animation-timeline', 'scroll()')
  );
}

export function ReaderPage({ client = apiClient }: ReaderPageProps) {
  const { sourceId, seriesId, chapterId } = useParams<{
    sourceId: string;
    seriesId: string;
    chapterId: string;
  }>();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [incognito] = useIncognito();

  const [series, setSeries] = useState<SeriesDetail | null>(null);
  const [metaReady, setMetaReady] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [savedProgress, setSavedProgress] = useState<ReadingProgress | null>(
    null,
  );
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [readChapterIds, setReadChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [prefs, setPrefs] = useState<ReaderPreferences>(
    DEFAULT_READER_PREFERENCES,
  );
  const [seriesOverride, setSeriesOverride] = useState<SeriesReaderOverride>(
    () => readSeriesOverride(sourceId, seriesId),
  );
  const [seriesOverrideEnabled, setSeriesOverrideEnabled] = useState(
    () => Object.keys(readSeriesOverride(sourceId, seriesId)).length > 0,
  );
  const [pages, setPages] = useState<ChapterPage[]>([]);
  const [pagesLoading, setPagesLoading] = useState(true);
  const [pagesError, setPagesError] = useState<string | null>(null);

  const [failedPanels, setFailedPanels] = useState<Record<number, boolean>>({});
  const [retryCounts, setRetryCounts] = useState<Record<number, number>>({});
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [autoScrollActive, setAutoScrollActive] = useState(false);
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(() =>
    readStoredNumber(AUTO_SCROLL_SPEED_KEY, 2, 1, 5),
  );
  const [dimmerPercent, setDimmerPercent] = useState(() =>
    readStoredNumber(READER_DIMMER_KEY, 0, 0, 60),
  );
  const [warmthPercent, setWarmthPercent] = useState(() =>
    readStoredNumber(READER_WARMTH_KEY, 0, 0, 40),
  );
  const [keepAwake, setKeepAwake] = useState(() =>
    readStoredBoolean(WAKE_LOCK_KEY, false),
  );
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const [longStripPanelIndex, setLongStripPanelIndex] = useState(0);
  const [pagesRetryToken, setPagesRetryToken] = useState(0);
  const [metaRetryToken, setMetaRetryToken] = useState(0);

  const markedReadRef = useRef(false);
  const restoredChapterRef = useRef<string | null>(null);
  const preloadedChapterRef = useRef<string | null>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Reload per-series override whenever navigating to a different series
  useEffect(() => {
    const loaded = readSeriesOverride(sourceId, seriesId);
    setSeriesOverride(loaded);
    setSeriesOverrideEnabled(Object.keys(loaded).length > 0);
  }, [sourceId, seriesId]);

  // Load series metadata, chapters, preferences, read chapters, and saved progress
  useEffect(() => {
    if (!sourceId || !seriesId) return;
    let cancelled = false;

    setMetaReady(false);
    setMetaError(null);
    setSeries(null);
    setSavedProgress(null);

    Promise.all([
      client.getSeries(sourceId, seriesId),
      client.getPreferences().catch(() => DEFAULT_READER_PREFERENCES),
      client.listReadChapters(sourceId, seriesId).catch(() => []),
      client.getProgress(sourceId, seriesId).catch(() => null),
    ])
      .then(async ([loadedSeries, loadedPrefs, loadedRead, loadedProgress]) => {
        if (cancelled) return;
        setSeries(loadedSeries);
        setPrefs(loadedPrefs);
        setReadChapterIds(new Set(loadedRead.map((item) => item.chapterId)));
        setSavedProgress(loadedProgress);
        setMetaReady(true);

        try {
          const allChapters: ChapterSummary[] = [];
          const seenIds = new Set<string>();
          const batchLimit = 500;
          let offset = 0;

          while (!cancelled) {
            const chaptersResult = await client.getChapters(sourceId, seriesId, {
              lang: loadedPrefs.preferredLanguage,
              order: 'asc',
              limit: batchLimit,
              ...(offset > 0 ? { offset } : {}),
            });
            for (const ch of chaptersResult.chapters) {
              if (!seenIds.has(ch.id)) {
                seenIds.add(ch.id);
                allChapters.push(ch);
              }
            }
            if (
              chaptersResult.chapters.length === 0 ||
              allChapters.length >= chaptersResult.total
            ) {
              break;
            }
            offset += chaptersResult.chapters.length;
          }

          if (!cancelled) {
            setChapters(allChapters);
          }
        } catch {
          // Non-fatal: reader can still display pages without full chapter list
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 429) {
          setMetaError(
            err.retryAfterSec
              ? `Rate limit reached. Please wait about ${err.retryAfterSec} seconds and try again.`
              : 'Rate limit reached. Please wait a moment and try again.',
          );
        } else {
          setMetaError(
            err instanceof Error ? err.message : 'Failed to load series.',
          );
        }
        setMetaReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [client, sourceId, seriesId, metaRetryToken]);

  // Load chapter pages with AbortController to prevent stale chapter flashes
  useEffect(() => {
    if (!sourceId || !seriesId || !chapterId) return;

    const controller = new AbortController();
    window.scrollTo(0, 0);
    markedReadRef.current = false;
    restoredChapterRef.current = null;
    setAutoScrollActive(false);
    setLongStripPanelIndex(0);
    panelRefs.current = [];
    setPages([]);
    setFailedPanels({});
    setRetryCounts({});
    setCurrentPageIndex(0);
    setPagesLoading(true);
    setPagesError(null);

    client
      .getChapterPages(sourceId, chapterId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setPages(result.pages);
        setPagesLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (err instanceof ApiError && err.status === 429) {
          setPagesError(
            err.retryAfterSec
              ? `Rate limit reached. Please wait about ${err.retryAfterSec} seconds and try again.`
              : 'Rate limit reached. Please wait a moment and try again.',
          );
        } else {
          setPagesError(
            err instanceof Error ? err.message : 'Failed to load chapter pages.',
          );
        }
        setPagesLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [client, sourceId, seriesId, chapterId, pagesRetryToken]);

  const effectivePrefs = useMemo(
    () => ({ ...prefs, ...seriesOverride }),
    [prefs, seriesOverride],
  );

  const resolvedSettings = useMemo(
    () => resolveReaderSettings(effectivePrefs, series?.contentType ?? 'unknown'),
    [effectivePrefs, series?.contentType],
  );

  const isLongStrip = resolvedSettings.readingMode === 'long-strip';
  const isDoublePage = resolvedSettings.readingMode === 'double-page';
  const isRtl = resolvedSettings.direction === 'rtl';
  const pageStep = isDoublePage ? 2 : 1;

  const isReaderReady = metaReady && !pagesLoading;
  const activeError = metaError ?? pagesError;
  const canPersist =
    metaReady && series !== null && series.title.trim().length > 0;

  // Restore saved pageIndex (paged) or scrollRatio (long-strip) once series, prefs, and pages are ready
  useEffect(() => {
    if (
      !isReaderReady ||
      activeError ||
      !chapterId ||
      pages.length === 0 ||
      restoredChapterRef.current === chapterId
    ) {
      return;
    }

    restoredChapterRef.current = chapterId;

    if (!savedProgress || savedProgress.chapterId !== chapterId) {
      return;
    }

    if (!isLongStrip) {
      const clamped = Math.min(
        pages.length - 1,
        Math.max(0, Math.floor(savedProgress.pageIndex)),
      );
      const aligned = isDoublePage ? clamped - (clamped % 2) : clamped;
      setCurrentPageIndex(aligned);
      return;
    }

    if (savedProgress.scrollRatio > 0) {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      if (maxScroll > 0) {
        window.scrollTo(0, Math.round(savedProgress.scrollRatio * maxScroll));
      }
    }
  }, [
    isReaderReady,
    activeError,
    chapterId,
    pages.length,
    savedProgress,
    isLongStrip,
    isDoublePage,
  ]);

  const currentChapterIndex = useMemo(
    () => chapters.findIndex((ch) => ch.id === chapterId),
    [chapters, chapterId],
  );
  const currentChapter =
    currentChapterIndex >= 0 ? chapters[currentChapterIndex] : null;
  const prevChapter =
    currentChapterIndex > 0 ? chapters[currentChapterIndex - 1] : null;
  const nextChapter =
    currentChapterIndex >= 0 && currentChapterIndex < chapters.length - 1
      ? chapters[currentChapterIndex + 1]
      : null;

  const persistProgress = useCallback(
    (pageIndex: number, scrollRatio: number) => {
      if (
        incognito ||
        !sourceId ||
        !seriesId ||
        !chapterId ||
        !canPersist ||
        !series
      ) {
        return;
      }
      void client
        .saveProgress(sourceId, seriesId, {
          seriesTitle: series.title,
          coverUrl: series.coverUrl ?? null,
          contentType: series.contentType,
          chapterId,
          chapterNumber: currentChapter?.chapterNumber ?? null,
          pageIndex,
          scrollRatio,
        })
        .catch(() => {
          // Best-effort persistence
        });
    },
    [
      incognito,
      client,
      sourceId,
      seriesId,
      chapterId,
      canPersist,
      series,
      currentChapter?.chapterNumber,
    ],
  );

  const markCurrentChapterRead = useCallback(() => {
    if (
      incognito ||
      !sourceId ||
      !seriesId ||
      !chapterId ||
      markedReadRef.current
    ) {
      return;
    }
    markedReadRef.current = true;
    setReadChapterIds((prev) => {
      const next = new Set(prev);
      next.add(chapterId);
      return next;
    });
    void client.markChapterRead(sourceId, seriesId, chapterId).catch(() => {
      markedReadRef.current = false;
    });
  }, [incognito, client, sourceId, seriesId, chapterId]);

  const preloadNextChapter = useCallback(() => {
    if (
      !sourceId ||
      !nextChapter ||
      preloadedChapterRef.current === nextChapter.id
    ) {
      return;
    }
    preloadedChapterRef.current = nextChapter.id;
    void client
      .getChapterPages(sourceId, nextChapter.id)
      .then((result) => {
        for (const page of result.pages.slice(0, 2)) {
          const img = new Image();
          img.src = page.imageUrl;
        }
      })
      .catch(() => {
        if (preloadedChapterRef.current === nextChapter.id) {
          preloadedChapterRef.current = null;
        }
      });
  }, [client, sourceId, nextChapter]);

  // Long-strip scrollend progress persistence
  const handleLongStripScrollEnd = useCallback(() => {
    if (!isLongStrip || !isReaderReady || !canPersist || pages.length === 0) {
      return;
    }

    const maxScroll =
      document.documentElement.scrollHeight - window.innerHeight;
    const rawRatio = maxScroll > 0 ? window.scrollY / maxScroll : 1;
    const scrollRatio = Math.min(1, Math.max(0, rawRatio));
    const estimatedPageIndex = Math.min(
      pages.length - 1,
      Math.max(0, Math.floor(scrollRatio * pages.length)),
    );

    persistProgress(estimatedPageIndex, scrollRatio);

    if (scrollRatio >= 0.8) {
      preloadNextChapter();
    }

    if (scrollRatio >= 0.9) {
      markCurrentChapterRead();
    }
  }, [
    isLongStrip,
    isReaderReady,
    canPersist,
    pages.length,
    persistProgress,
    preloadNextChapter,
    markCurrentChapterRead,
  ]);

  useScrollEnd(
    isLongStrip && isReaderReady ? window : null,
    handleLongStripScrollEnd,
  );

  // JS scroll fallback for progress bar ONLY when CSS scroll-driven animations are unsupported
  useEffect(() => {
    if (!isLongStrip || supportsScrollDrivenTimeline()) {
      return;
    }

    const updateProgressBar = () => {
      const bar = progressBarRef.current;
      if (!bar) return;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio =
        maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };

    updateProgressBar();
    window.addEventListener('scroll', updateProgressBar, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateProgressBar);
    };
  }, [isLongStrip, pages.length]);

  // Paged mode navigation helpers
  const goNextPage = useCallback(() => {
    setCurrentPageIndex((prev) => {
      if (pages.length === 0) return 0;
      const next = prev + pageStep;
      return next < pages.length ? next : prev;
    });
  }, [pages.length, pageStep]);

  const goPrevPage = useCallback(() => {
    setCurrentPageIndex((prev) => Math.max(0, prev - pageStep));
  }, [pageStep]);

  // Preload next 2 upcoming pages in paged mode
  useEffect(() => {
    if (isLongStrip || pages.length === 0) {
      return;
    }
    const upcoming = pages.slice(
      currentPageIndex + pageStep,
      currentPageIndex + pageStep + 2,
    );
    for (const page of upcoming) {
      const img = new Image();
      img.src = page.imageUrl;
    }
  }, [isLongStrip, pages, currentPageIndex, pageStep]);

  // Pause auto-scroll when modals open or chapter mode leaves long-strip
  useEffect(() => {
    if (settingsOpen || chaptersOpen || !isLongStrip) {
      setAutoScrollActive(false);
    }
  }, [settingsOpen, chaptersOpen, isLongStrip]);

  // Auto-scroll loop for hands-free long-strip reading
  useEffect(() => {
    if (!autoScrollActive || !isLongStrip || settingsOpen || chaptersOpen) {
      return;
    }

    let rafId = 0;
    let lastTime: number | null = null;
    let cancelled = false;
    const speedPxPerSec = autoScrollSpeed * 45;

    const tick = (now: number) => {
      if (cancelled) return;
      if (lastTime !== null) {
        const dt = Math.min(0.25, Math.max(0, (now - lastTime) / 1000));
        window.scrollBy(0, speedPxPerSec * dt);
        const maxBottom = document.documentElement.scrollHeight - 2;
        if (window.scrollY + window.innerHeight >= maxBottom) {
          setAutoScrollActive(false);
          return;
        }
      }
      lastTime = now;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAutoScrollActive(false);
      }
    };
    window.addEventListener('keydown', handleEscape);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [autoScrollActive, isLongStrip, settingsOpen, chaptersOpen, autoScrollSpeed]);

  // Auto-hide reader bars on scroll down in long-strip mode and reveal on scroll up
  useEffect(() => {
    if (!isLongStrip || !isReaderReady || settingsOpen || chaptersOpen) {
      return;
    }

    let lastScrollY = Math.max(0, window.scrollY);
    const handleScroll = () => {
      const currentY = Math.max(0, window.scrollY);
      if (currentY - lastScrollY > 12 && currentY > 80) {
        setToolbarVisible(false);
        lastScrollY = currentY;
      } else if (lastScrollY - currentY > 12 || currentY <= 24) {
        setToolbarVisible(true);
        lastScrollY = currentY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isLongStrip, isReaderReady, settingsOpen, chaptersOpen]);

  // Screen Wake Lock (Keep screen awake while reading or auto-scrolling)
  useEffect(() => {
    if (!keepAwake && !autoScrollActive) {
      return;
    }
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
      return;
    }

    let cancelled = false;
    let sentinel: { release: () => Promise<void> } | null = null;

    const acquire = async () => {
      try {
        const lock = await nav.wakeLock!.request('screen');
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
      } catch {
        // Ignore wake lock errors (unsupported / low battery / denied)
      }
    };

    void acquire();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [keepAwake, autoScrollActive]);

  // Sync fullscreen state with browser fullscreenchange event
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Global reader shortcuts: a (auto-scroll in long-strip), [ (prev ch), ] (next ch)
  useEffect(() => {
    if (settingsOpen || chaptersOpen) return;

    const handleGlobalShortcuts = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (isLongStrip && (event.key === 'a' || event.key === 'A')) {
        event.preventDefault();
        setAutoScrollActive((prev) => !prev);
      } else if (event.key === '[' && prevChapter && sourceId && seriesId) {
        event.preventDefault();
        navigate(
          `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(prevChapter.id)}`,
        );
      } else if (event.key === ']' && nextChapter && sourceId && seriesId) {
        event.preventDefault();
        navigate(
          `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(nextChapter.id)}`,
        );
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => {
      window.removeEventListener('keydown', handleGlobalShortcuts);
    };
  }, [
    settingsOpen,
    chaptersOpen,
    isLongStrip,
    prevChapter,
    nextChapter,
    sourceId,
    seriesId,
    navigate,
  ]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const canUseFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  // Persist progress & auto-mark read in paged mode
  useEffect(() => {
    if (isLongStrip || !isReaderReady || !canPersist || pages.length === 0) {
      return;
    }

    const isLastSpread = currentPageIndex + pageStep >= pages.length;
    const scrollRatio =
      pages.length > 1
        ? Math.min(1, currentPageIndex / (pages.length - 1))
        : 1;

    if (currentPageIndex > 0 || isLastSpread) {
      persistProgress(currentPageIndex, scrollRatio);
    }

    if ((currentPageIndex + pageStep) / pages.length >= 0.8) {
      preloadNextChapter();
    }

    if (isLastSpread) {
      markCurrentChapterRead();
    }
  }, [
    isLongStrip,
    isReaderReady,
    canPersist,
    pages.length,
    currentPageIndex,
    pageStep,
    persistProgress,
    preloadNextChapter,
    markCurrentChapterRead,
  ]);

  // Keyboard navigation in paged mode
  useEffect(() => {
    if (isLongStrip || settingsOpen || chaptersOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (isRtl) {
          goNextPage();
        } else {
          goPrevPage();
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (isRtl) {
          goPrevPage();
        } else {
          goNextPage();
        }
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        if (event.shiftKey) {
          goPrevPage();
        } else {
          goNextPage();
        }
      } else if (event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        goNextPage();
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        goPrevPage();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isLongStrip, isRtl, settingsOpen, chaptersOpen, goNextPage, goPrevPage]);

  const handlePanelError = useCallback((pageIndex: number) => {
    setFailedPanels((prev) => ({ ...prev, [pageIndex]: true }));
  }, []);

  const handlePanelRetry = useCallback((pageIndex: number) => {
    setRetryCounts((prev) => ({
      ...prev,
      [pageIndex]: (prev[pageIndex] ?? 0) + 1,
    }));
    setFailedPanels((prev) => ({ ...prev, [pageIndex]: false }));
  }, []);

  const handleUpdatePrefs = useCallback(
    async (partial: Partial<ReaderPreferences>) => {
      if (seriesOverrideEnabled && sourceId && seriesId) {
        setSeriesOverride((prev) => {
          const next = { ...prev, ...partial };
          writeSeriesOverride(sourceId, seriesId, next);
          return next;
        });
        return;
      }
      setPrefs((prev) => ({ ...prev, ...partial }));
      try {
        const saved = await client.updatePreferences(partial);
        setPrefs(saved);
      } catch {
        // Keep optimistic UI update on transient failure
      }
    },
    [client, seriesOverrideEnabled, sourceId, seriesId],
  );

  const handleResetSeriesOverride = useCallback(() => {
    setSeriesOverride({});
    setSeriesOverrideEnabled(false);
    if (sourceId && seriesId) {
      clearSeriesOverride(sourceId, seriesId);
    }
  }, [sourceId, seriesId]);

  const visiblePagedPages = useMemo(() => {
    if (isLongStrip || pages.length === 0) return [];
    return pages.slice(currentPageIndex, currentPageIndex + pageStep);
  }, [isLongStrip, pages, currentPageIndex, pageStep]);

  const pagedProgressRatio =
    !isLongStrip && pages.length > 0
      ? Math.min(1, (currentPageIndex + visiblePagedPages.length) / pages.length)
      : 0;

  const pageCounterText = useMemo(() => {
    if (pages.length === 0) return '';
    if (isLongStrip) {
      return `${pages.length} pages`;
    }
    if (isDoublePage && visiblePagedPages.length > 1) {
      return `${currentPageIndex + 1}–${currentPageIndex + visiblePagedPages.length} / ${pages.length}`;
    }
    return `${currentPageIndex + 1} / ${pages.length}`;
  }, [
    pages.length,
    isLongStrip,
    isDoublePage,
    visiblePagedPages.length,
    currentPageIndex,
  ]);

  const readerStyle = useMemo(
    () =>
      ({
        '--reader-max-width': `${effectivePrefs.maxWidthPx}px`,
      }) as CSSProperties,
    [effectivePrefs.maxWidthPx],
  );

  const seriesHref =
    sourceId && seriesId
      ? `/series/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}`
      : '/';

  const canGoPrevPage = currentPageIndex > 0;
  const canGoNextPage = currentPageIndex + pageStep < pages.length;

  return (
    <div
      className="reader-page"
      data-reader-bg={effectivePrefs.readerBackground}
      style={readerStyle}
    >
      <div
        ref={progressBarRef}
        className={
          isLongStrip
            ? 'reader-progress-bar'
            : 'reader-progress-bar reader-progress-bar--paged'
        }
        style={
          !isLongStrip
            ? { transform: `scaleX(${pagedProgressRatio})` }
            : undefined
        }
        aria-hidden="true"
      />

      {dimmerPercent > 0 && (
        <div
          className="reader-dimmer"
          style={{ opacity: dimmerPercent / 100 }}
          aria-hidden="true"
        />
      )}

      {warmthPercent > 0 && (
        <div
          className="reader-warmth"
          style={{ opacity: warmthPercent / 100 }}
          aria-hidden="true"
        />
      )}

      <header
        className={
          toolbarVisible
            ? 'reader-toolbar'
            : 'reader-toolbar reader-toolbar--hidden'
        }
        inert={!toolbarVisible}
      >
        <div className="reader-toolbar__left">
          <Link to={seriesHref} className="btn btn-ghost">
            ← Series
          </Link>
          <div className="reader-toolbar__meta">
            <h1 className="reader-toolbar__title">
              {series?.title ?? 'Reader'}
            </h1>
            {currentChapter && (
              <span className="reader-toolbar__chapter">
                {formatChapterLabel(currentChapter)}
                {currentChapter.title ? ` — ${currentChapter.title}` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="reader-toolbar__right">
          {incognito && (
            <span className="badge badge--incognito">Incognito</span>
          )}
          {canUseFullscreen && (
            <button
              type="button"
              className="btn btn-ghost reader-toolbar__fullscreen"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
          )}
          {pageCounterText && (
            <span className="reader-toolbar__counter tabular-nums">
              {pageCounterText}
            </span>
          )}
        </div>
      </header>

      <div
        className="reader-stage"
        onWheel={() => {
          if (autoScrollActive) {
            setAutoScrollActive(false);
          }
        }}
        onTouchStart={() => {
          if (autoScrollActive) {
            setAutoScrollActive(false);
          }
        }}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('button, a, dialog, nav')) {
            return;
          }
          setToolbarVisible((prev) => !prev);
        }}
      >
        {pagesLoading || !metaReady ? (
          <div className="reader-status" role="status">
            Loading chapter pages…
          </div>
        ) : metaError || pagesError ? (
          <div className="reader-status" role="alert">
            <p>{metaError ?? pagesError}</p>
            <div className="reader-status__actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (metaError) {
                    setMetaRetryToken((n) => n + 1);
                  } else {
                    setPagesRetryToken((n) => n + 1);
                  }
                }}
              >
                Retry
              </button>
              <Link to={seriesHref} className="btn">
                Back to Series
              </Link>
            </div>
          </div>
        ) : pages.length === 0 ? (
          <div className="reader-status">
            <p>No pages available for this chapter.</p>
          </div>
        ) : isLongStrip ? (
          <div
            className={`reader-long-strip reader-long-strip--fit-${effectivePrefs.fitMode}`}
          >
            {pages.map((page, index) => {
              const isDeferred = index >= 2;
              const isFailed = Boolean(failedPanels[page.index]);
              const retryCount = retryCounts[page.index] ?? 0;
              const src = withRetryParam(page.imageUrl, retryCount);

              return (
                <div
                  key={`${chapterId}-${page.index}`}
                  ref={(el) => {
                    panelRefs.current[index] = el;
                  }}
                  className={
                    isDeferred
                      ? 'reader-panel reader-panel--deferred'
                      : 'reader-panel'
                  }
                >
                  {isFailed ? (
                    <div className="reader-panel-error">
                      <p className="reader-panel-error__text">
                        Failed to load page {index + 1}
                      </p>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => handlePanelRetry(page.index)}
                      >
                        Retry
                      </button>
                    </div>
                  ) : isDeferred ? (
                    <img
                      className="reader-panel__img"
                      src={src}
                      alt={`Page ${index + 1}`}
                      loading="lazy"
                      decoding="async"
                      onError={() => handlePanelError(page.index)}
                    />
                  ) : (
                    <img
                      className="reader-panel__img"
                      src={src}
                      alt={`Page ${index + 1}`}
                      fetchPriority="high"
                      decoding="async"
                      onError={() => handlePanelError(page.index)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className={`reader-paged reader-paged--fit-${effectivePrefs.fitMode}${
              isDoublePage ? ' reader-paged--double' : ''
            }`}
          >
            <div
              className={`reader-paged__spread${
                isRtl ? ' reader-paged__spread--rtl' : ''
              }`}
              onClick={(event) => {
                const target = event.target as HTMLElement;
                if (target.closest('button, a, dialog')) {
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) {
                  return;
                }
                const ratio = (event.clientX - rect.left) / rect.width;
                if (ratio < 0.25) {
                  event.stopPropagation();
                  if (isRtl) {
                    goNextPage();
                  } else {
                    goPrevPage();
                  }
                } else if (ratio > 0.75) {
                  event.stopPropagation();
                  if (isRtl) {
                    goPrevPage();
                  } else {
                    goNextPage();
                  }
                }
              }}
            >
              {visiblePagedPages.map((page, offset) => {
                const pageNumber = currentPageIndex + offset + 1;
                const isFailed = Boolean(failedPanels[page.index]);
                const retryCount = retryCounts[page.index] ?? 0;
                const src = withRetryParam(page.imageUrl, retryCount);

                return (
                  <div
                    key={`${chapterId}-${page.index}`}
                    className="reader-paged__page"
                  >
                    {isFailed ? (
                      <div className="reader-panel-error">
                        <p className="reader-panel-error__text">
                          Failed to load page {pageNumber}
                        </p>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => handlePanelRetry(page.index)}
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <img
                        className="reader-paged__img"
                        src={src}
                        alt={`Page ${pageNumber}`}
                        fetchPriority="high"
                        decoding="async"
                        onError={() => handlePanelError(page.index)}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="reader-paged__controls">
              <button
                type="button"
                className="btn"
                disabled={!canGoPrevPage}
                onClick={goPrevPage}
              >
                Previous Page
              </button>
              <button
                type="button"
                className="btn"
                disabled={!canGoNextPage}
                onClick={goNextPage}
              >
                Next Page
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="reader-footer">
        {prevChapter && sourceId && seriesId ? (
          <Link
            to={`/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(prevChapter.id)}`}
            className="btn"
          >
            ← Previous Chapter
          </Link>
        ) : (
          <button type="button" className="btn" disabled>
            ← Previous Chapter
          </button>
        )}

        <Link to={seriesHref} className="btn btn-ghost">
          Back to Series
        </Link>

        {nextChapter && sourceId && seriesId ? (
          <Link
            to={`/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(nextChapter.id)}`}
            className="btn btn-primary"
          >
            Next Chapter →
          </Link>
        ) : (
          <button type="button" className="btn btn-primary" disabled>
            Next Chapter →
          </button>
        )}
      </footer>

      <nav
        className={
          toolbarVisible
            ? 'reader-bottom-bar'
            : 'reader-bottom-bar reader-bottom-bar--hidden'
        }
        aria-label="Reader controls"
        inert={!toolbarVisible}
      >
        {pages.length > 1 && (
          <div className="reader-bottom-bar__scrubber">
            <input
              type="range"
              className="reader-scrubber"
              min={1}
              max={pages.length}
              value={Math.min(
                pages.length,
                (isLongStrip ? longStripPanelIndex : currentPageIndex) + 1,
              )}
              aria-label="Jump to page"
              onChange={(event) => {
                const targetIndex = Number(event.target.value) - 1;
                const clamped = Math.min(
                  pages.length - 1,
                  Math.max(0, targetIndex),
                );
                if (isLongStrip) {
                  setLongStripPanelIndex(clamped);
                  panelRefs.current[clamped]?.scrollIntoView({
                    behavior: 'auto',
                    block: 'start',
                  });
                } else {
                  const aligned = isDoublePage
                    ? clamped - (clamped % pageStep)
                    : clamped;
                  setCurrentPageIndex(aligned);
                }
              }}
            />
          </div>
        )}
        <div className="reader-bottom-bar__actions">
          {prevChapter && sourceId && seriesId ? (
            <Link
              to={`/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(prevChapter.id)}`}
              className="btn btn-ghost reader-bottom-bar__control"
            >
              Prev Ch.
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn-ghost reader-bottom-bar__control"
              disabled
            >
              Prev Ch.
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost reader-bottom-bar__control"
            onClick={() => setChaptersOpen(true)}
          >
            Chapters
          </button>

          {isLongStrip && (
            <button
              type="button"
              className="btn btn-ghost reader-bottom-bar__control"
              aria-pressed={autoScrollActive}
              onClick={() => setAutoScrollActive((prev) => !prev)}
            >
              {autoScrollActive ? 'Pause' : 'Auto-Scroll'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost reader-bottom-bar__control"
            onClick={() => {
              setAutoScrollActive(false);
              setSettingsOpen(true);
            }}
          >
            Settings
          </button>

          {nextChapter && sourceId && seriesId ? (
            <Link
              to={`/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(nextChapter.id)}`}
              className="btn btn-ghost reader-bottom-bar__control"
            >
              Next Ch.
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn-ghost reader-bottom-bar__control"
              disabled
            >
              Next Ch.
            </button>
          )}
        </div>
      </nav>

      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Reader Settings"
      >
        <div className="settings-stack">
          <div className="settings-group">
            <label className="settings-checkbox">
              <input
                type="checkbox"
                aria-label="Save settings for this series only"
                checked={seriesOverrideEnabled}
                onChange={(event) => {
                  setSeriesOverrideEnabled(event.target.checked);
                }}
              />
              <span>Save settings for this series only</span>
            </label>
            {Object.keys(seriesOverride).length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={handleResetSeriesOverride}
              >
                Reset series override
              </button>
            )}
          </div>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Reading Mode</legend>
            <div className="filter-pills" role="group" aria-label="Reading Mode">
              {READING_MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={effectivePrefs.readingMode === option.value}
                  onClick={() =>
                    void handleUpdatePrefs({ readingMode: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Direction</legend>
            <div className="filter-pills" role="group" aria-label="Direction">
              {DIRECTION_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={effectivePrefs.direction === option.value}
                  onClick={() =>
                    void handleUpdatePrefs({ direction: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Canvas</legend>
            <div className="filter-pills" role="group" aria-label="Canvas">
              {READER_BG_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={effectivePrefs.readerBackground === option.value}
                  onClick={() =>
                    void handleUpdatePrefs({ readerBackground: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Fit Mode</legend>
            <div className="filter-pills" role="group" aria-label="Fit Mode">
              {FIT_MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={effectivePrefs.fitMode === option.value}
                  onClick={() =>
                    void handleUpdatePrefs({ fitMode: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="settings-group">
            <label
              htmlFor="reader-max-width"
              className="settings-group__legend"
            >
              Max Width
            </label>
            <div className="reader-settings-range">
              <input
                id="reader-max-width"
                type="range"
                min={500}
                max={1400}
                step={50}
                value={effectivePrefs.maxWidthPx}
                onChange={(event) =>
                  void handleUpdatePrefs({
                    maxWidthPx: Number(event.target.value),
                  })
                }
              />
              <span className="reader-settings-range__value tabular-nums">
                {effectivePrefs.maxWidthPx}px
              </span>
            </div>
          </div>

          <div className="settings-group">
            <label
              htmlFor="reader-autoscroll-speed"
              className="settings-group__legend"
            >
              Auto-Scroll Speed
            </label>
            <div className="reader-settings-range">
              <input
                id="reader-autoscroll-speed"
                type="range"
                aria-label="Auto-scroll speed"
                min={1}
                max={5}
                step={1}
                value={autoScrollSpeed}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setAutoScrollSpeed(next);
                  writeStoredNumber(AUTO_SCROLL_SPEED_KEY, next);
                }}
              />
              <span className="reader-settings-range__value tabular-nums">
                {autoScrollSpeed}x
              </span>
            </div>
          </div>

          <div className="settings-group">
            <label
              htmlFor="reader-screen-dimmer"
              className="settings-group__legend"
            >
              Screen Dimmer
            </label>
            <div className="reader-settings-range">
              <input
                id="reader-screen-dimmer"
                type="range"
                aria-label="Screen dimmer"
                min={0}
                max={60}
                step={5}
                value={dimmerPercent}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setDimmerPercent(next);
                  writeStoredNumber(READER_DIMMER_KEY, next);
                }}
              />
              <span className="reader-settings-range__value tabular-nums">
                {dimmerPercent}%
              </span>
            </div>
          </div>

          <div className="settings-group">
            <label
              htmlFor="reader-warm-tint"
              className="settings-group__legend"
            >
              Warm Tint
            </label>
            <div className="reader-settings-range">
              <input
                id="reader-warm-tint"
                type="range"
                aria-label="Warm tint"
                min={0}
                max={40}
                step={5}
                value={warmthPercent}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setWarmthPercent(next);
                  writeStoredNumber(READER_WARMTH_KEY, next);
                }}
              />
              <span className="reader-settings-range__value tabular-nums">
                {warmthPercent}%
              </span>
            </div>
          </div>

          <div className="settings-group">
            <label className="settings-checkbox">
              <input
                type="checkbox"
                aria-label="Keep screen awake"
                checked={keepAwake}
                onChange={(event) => {
                  const next = event.target.checked;
                  setKeepAwake(next);
                  writeStoredBoolean(WAKE_LOCK_KEY, next);
                }}
              />
              <span>Keep screen awake</span>
            </label>
          </div>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Theme</legend>
            <div className="filter-pills" role="group" aria-label="Theme">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={theme === option.value}
                  onClick={() => setTheme(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </ModalDialog>

      <ModalDialog
        open={chaptersOpen}
        onClose={() => setChaptersOpen(false)}
        title="Chapters"
      >
        {chapters.length === 0 ? (
          <p className="reader-panel-error__text">No chapters loaded.</p>
        ) : (
          <ul className="reader-chapter-list">
            {chapters.map((chapter) => {
              const isCurrent = chapter.id === chapterId;
              const isRead = readChapterIds.has(chapter.id);
              return (
                <li key={chapter.id}>
                  <button
                    type="button"
                    className={`reader-chapter-list__item${
                      isCurrent ? ' reader-chapter-list__item--current' : ''
                    }${isRead ? ' reader-chapter-list__item--read' : ''}`}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => {
                      setChaptersOpen(false);
                      if (sourceId && seriesId) {
                        navigate(
                          `/read/${encodeURIComponent(sourceId)}/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapter.id)}`,
                        );
                      }
                    }}
                  >
                    <span className="reader-chapter-list__meta">
                      <span className="reader-chapter-list__label">
                        {formatChapterLabel(chapter)}
                      </span>
                      {chapter.title && (
                        <span className="reader-chapter-list__title">
                          {chapter.title}
                        </span>
                      )}
                    </span>
                    <span className="reader-chapter-list__badges">
                      {isCurrent && <span className="badge">Current</span>}
                      {isRead && <span className="badge">Read</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </ModalDialog>
    </div>
  );
}
