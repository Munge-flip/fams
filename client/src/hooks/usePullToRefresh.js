import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';

// The gesture is native-only. Mobile browsers and the Vercel build already have the
// platform's own pull-to-refresh, so the listeners are never registered there.
// VITE_FORCE_PULL_REFRESH exists only to exercise the gesture on a desktop browser.
export const PULL_TO_REFRESH_ENABLED = Capacitor.isNativePlatform()
  || import.meta.env.VITE_FORCE_PULL_REFRESH === 'true';

// Finger travel is reduced before it becomes indicator travel; the trigger threshold is
// measured against that resisted distance. ~117px of finger movement reaches 70px.
const RESISTANCE = 0.6;
export const PULL_TRIGGER_DISTANCE = 70;
const MAX_PULL_DISTANCE = 108;
const REFRESH_REST_DISTANCE = 56;
const DIRECTION_LOCK_PX = 4;

// Touches that begin on a control or inside an open overlay belong to that control.
// The combobox trigger is included so the filter dropdown does not read as a drag handle
// while its option list is open.
const INTERACTIVE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="listbox"]',
  '[role="combobox"][aria-expanded="true"]',
  '[data-pull-to-refresh-ignore]',
].join(',');

const rootScroller = () => document.scrollingElement || document.documentElement;

const isAtTop = () => (rootScroller()?.scrollTop || 0) <= 0;

// A touch that starts inside a nested vertical scroller owns the gesture until that
// scroller reaches its own top. Horizontal-only scrollers (the deadline strip) are not
// excluded here; the direction lock keeps their horizontal swipes from becoming pulls.
const isInsideScrolledContainer = (target) => {
  let node = target instanceof Element ? target : target?.parentElement;

  while (node && node !== document.body && node !== document.documentElement) {
    const { overflowY } = getComputedStyle(node);
    const scrollsVertically = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';

    if (scrollsVertically && node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 0) {
      return true;
    }

    node = node.parentElement;
  }

  return false;
};

export default function usePullToRefresh(onRefresh) {
  const [pullDistance, setPullDistance] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshRef = useRef(onRefresh);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const gestureRef = useRef({ tracking: false, active: false, axis: null, startX: 0, startY: 0 });

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!PULL_TO_REFRESH_ENABLED) return undefined;

    const root = document.documentElement;
    root.classList.add('fams-pull-to-refresh');

    const reset = () => {
      const gesture = gestureRef.current;
      gesture.tracking = false;
      gesture.active = false;
      gesture.axis = null;
      pullRef.current = 0;
      setDragging(false);
      if (!refreshingRef.current) setPullDistance(0);
    };

    const handleTouchStart = (event) => {
      if (refreshingRef.current || event.touches.length !== 1) return;
      if (!isAtTop()) return;

      const target = event.target;
      if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;
      if (isInsideScrolledContainer(target)) return;

      const touch = event.touches[0];
      gestureRef.current = {
        tracking: true,
        active: false,
        axis: null,
        startX: touch.clientX,
        startY: touch.clientY,
      };
    };

    const handleTouchMove = (event) => {
      const gesture = gestureRef.current;
      if (!gesture.tracking) return;

      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1) {
        reset();
        return;
      }

      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;

      if (!gesture.axis) {
        if (Math.abs(dx) < DIRECTION_LOCK_PX && Math.abs(dy) < DIRECTION_LOCK_PX) return;

        // Lock to the dominant axis once. A horizontal swipe (the deadline calendar) or an
        // upward drag is released to the browser before any default is prevented.
        if (Math.abs(dx) > Math.abs(dy) || dy <= 0) {
          reset();
          return;
        }

        gesture.axis = 'y';
        gesture.active = true;
        setDragging(true);
      }

      if (!gesture.active) return;

      if (dy <= 0) {
        reset();
        return;
      }

      // Only an active pull cancels native scrolling. The listener itself is non-passive
      // so normal scrolling is untouched when no pull is in progress.
      event.preventDefault();

      const distance = Math.min(dy * RESISTANCE, MAX_PULL_DISTANCE);
      pullRef.current = distance;
      setPullDistance(distance);
    };

    const finish = (allowRefresh) => {
      const gesture = gestureRef.current;
      if (!gesture.tracking) return;

      const shouldRefresh = allowRefresh
        && gesture.active
        && pullRef.current >= PULL_TRIGGER_DISTANCE;

      gesture.tracking = false;
      gesture.active = false;
      gesture.axis = null;

      if (!shouldRefresh) {
        pullRef.current = 0;
        setDragging(false);
        setPullDistance(0);
        return;
      }

      refreshingRef.current = true;
      setDragging(false);
      setRefreshing(true);
      pullRef.current = REFRESH_REST_DISTANCE;
      setPullDistance(REFRESH_REST_DISTANCE);

      Promise.resolve(onRefreshRef.current?.())
        .catch(() => {})
        .finally(() => {
          refreshingRef.current = false;
          pullRef.current = 0;
          setRefreshing(false);
          setPullDistance(0);
        });
    };

    const handleTouchEnd = () => finish(true);
    const handleTouchCancel = () => finish(false);

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd);
    document.addEventListener('touchcancel', handleTouchCancel);

    return () => {
      root.classList.remove('fams-pull-to-refresh');
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);

  return { pullDistance, dragging, refreshing };
}
