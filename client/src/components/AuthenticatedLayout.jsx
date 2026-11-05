import { useCallback, useState } from 'react';
import { Outlet } from 'react-router-dom';
import PullToRefreshIndicator from './PullToRefreshIndicator';
import usePullToRefresh, { PULL_TO_REFRESH_ENABLED } from '../hooks/usePullToRefresh';
import { waitForPageSettled } from '../utils/networkActivity';

// Shared authenticated shell. Refreshing bumps a counter used as the outlet key, so the
// current page remounts and re-runs its own effects without rebuilding the app or
// re-checking the session. Page-local state (search text, filters) is intentionally reset.
export default function AuthenticatedLayout() {
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await waitForPageSettled();
  }, []);

  const { pullDistance, dragging, refreshing } = usePullToRefresh(refresh);

  return (
    <>
      {PULL_TO_REFRESH_ENABLED && (
        <PullToRefreshIndicator
          distance={pullDistance}
          dragging={dragging}
          refreshing={refreshing}
        />
      )}
      <Outlet key={refreshKey} />
    </>
  );
}
