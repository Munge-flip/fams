import { PULL_TRIGGER_DISTANCE } from '../hooks/usePullToRefresh';

// While refreshing the indicator rests below the safe area; while dragging it follows the
// finger. Both states reuse the app's blue accent token and neutral card chrome.
const REFRESH_REST_DISTANCE = 56;

export default function PullToRefreshIndicator({ distance, dragging, refreshing }) {
  const visible = refreshing || distance > 0;
  const offset = refreshing ? REFRESH_REST_DISTANCE : distance;
  const progress = Math.min(distance / PULL_TRIGGER_DISTANCE, 1);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      data-pull-to-refresh=""
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div
        className="mt-2 flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm"
        style={{
          transform: `translate3d(0, ${offset}px, 0)`,
          opacity: visible ? 1 : 0,
          transition: dragging ? 'none' : 'transform 200ms ease-out, opacity 200ms ease-out',
        }}
      >
        <svg
          aria-hidden="true"
          className={`h-4 w-4 text-blue-600 ${refreshing ? 'animate-spin' : ''}`}
          fill="none"
          style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}
          viewBox="0 0 24 24"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="currentColor"
            strokeDasharray="14 42"
            strokeLinecap="round"
            strokeWidth="2.5"
          />
        </svg>
      </div>
      <span className="sr-only" role="status">{refreshing ? 'Refreshing…' : ''}</span>
    </div>
  );
}
