import '@testing-library/jest-dom/vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useScrollEnd } from '../../../src/client/hooks/useScrollEnd';

const hadOnScrollEnd = 'onscrollend' in window;
const originalOnScrollEndDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'onscrollend',
);

function setScrollEndSupport(supported: boolean) {
  if (supported) {
    Object.defineProperty(window, 'onscrollend', {
      configurable: true,
      writable: true,
      value: null,
    });
  } else {
    delete (window as unknown as Record<string, unknown>).onscrollend;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (hadOnScrollEnd && originalOnScrollEndDescriptor) {
    Object.defineProperty(window, 'onscrollend', originalOnScrollEndDescriptor);
  } else {
    delete (window as unknown as Record<string, unknown>).onscrollend;
  }
});

describe('useScrollEnd', () => {
  it('uses native scrollend listener when onscrollend is supported in window', () => {
    setScrollEndSupport(true);
    const target = document.createElement('div');
    const onScrollEnd = vi.fn();

    renderHook(() => useScrollEnd(target, onScrollEnd));

    // Plain scroll should not trigger callback when native scrollend is supported
    target.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(300);
    expect(onScrollEnd).not.toHaveBeenCalled();

    // Native scrollend fires immediately
    target.dispatchEvent(new Event('scrollend'));
    expect(onScrollEnd).toHaveBeenCalledTimes(1);
  });

  it('falls back to 150ms debounced scroll when onscrollend is unsupported', () => {
    setScrollEndSupport(false);
    const target = document.createElement('div');
    const onScrollEnd = vi.fn();

    renderHook(() => useScrollEnd(target, onScrollEnd));

    target.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    expect(onScrollEnd).not.toHaveBeenCalled();

    // Another scroll resets the 150ms debounce timer
    target.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    expect(onScrollEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(50);
    expect(onScrollEnd).toHaveBeenCalledTimes(1);
  });

  it('uses the latest callback without requiring caller memoization', () => {
    setScrollEndSupport(true);
    const target = document.createElement('div');
    const first = vi.fn();
    const second = vi.fn();

    const { rerender } = renderHook(
      ({ cb }) => useScrollEnd(target, cb),
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });

    target.dispatchEvent(new Event('scrollend'));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing when target is null and cleans up timers on unmount', () => {
    setScrollEndSupport(false);
    const onScrollEnd = vi.fn();

    const { unmount } = renderHook(() => useScrollEnd(null, onScrollEnd));
    unmount();
    expect(onScrollEnd).not.toHaveBeenCalled();

    const target = document.createElement('div');
    const mounted = renderHook(() => useScrollEnd(target, onScrollEnd));
    target.dispatchEvent(new Event('scroll'));
    mounted.unmount();

    vi.advanceTimersByTime(300);
    expect(onScrollEnd).not.toHaveBeenCalled();
  });
});
