import { useEffect, useRef } from 'react';

export function useScrollEnd(
  target: Window | HTMLElement | null,
  onScrollEnd: () => void,
  fallbackDelayMs = 150,
): void {
  const callbackRef = useRef(onScrollEnd);

  useEffect(() => {
    callbackRef.current = onScrollEnd;
  }, [onScrollEnd]);

  useEffect(() => {
    if (!target) {
      return;
    }

    if ('onscrollend' in window) {
      const handleScrollEnd = () => {
        callbackRef.current();
      };
      target.addEventListener('scrollend', handleScrollEnd, { passive: true });
      return () => {
        target.removeEventListener('scrollend', handleScrollEnd);
      };
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const handleScroll = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      timeoutId = setTimeout(() => {
        timeoutId = undefined;
        callbackRef.current();
      }, fallbackDelayMs);
    };

    target.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      target.removeEventListener('scroll', handleScroll);
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    };
  }, [target, fallbackDelayMs]);
}
