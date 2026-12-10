import { useCallback, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import PullToRefreshIndicator from './PullToRefreshIndicator';
import ResidentBottomNav from './ResidentBottomNav';
import usePullToRefresh, { PULL_TO_REFRESH_ENABLED } from '../hooks/usePullToRefresh';
import { waitForPageSettled } from '../utils/networkActivity';
import { useAuth } from '../context/AuthContext';

// Desktop sidebar mirrors the administrator shell so both roles navigate the same way.
const navigation = [
  { label: 'Dashboard', to: '/dashboard', end: true },
  { label: 'Programs', to: '/programs' },
  { label: 'My Applications', to: '/applications' },
  { label: 'Profile', to: '/profile' },
  { label: 'Settings', to: '/settings' },
];

const linkClasses = ({ isActive }) => `flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold transition ${isActive ? 'bg-white text-black shadow-sm' : 'text-gray-300 hover:bg-gray-800 hover:text-white'}`;

function ResidentSidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const handleLogout = async () => {
    if (!window.confirm('Log out of your FAMS account?')) return;

    try {
      setLoggingOut(true);
      setLogoutError('');
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(error.message || 'Unable to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <aside className="hidden border-r border-gray-800 bg-black text-white md:fixed md:inset-y-0 md:flex md:w-64 md:flex-col">
      <div className="px-6 py-7">
        <p className="text-sm font-bold tracking-[0.2em]">FAMS</p>
        <span className="mt-2 inline-flex max-w-full items-center truncate rounded-full border border-gray-700 px-2.5 py-1 text-xs font-semibold text-gray-300">
          {user?.barangay?.name ? `Brgy. ${user.barangay.name}` : 'Barangay not assigned'}
        </span>
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-4" aria-label="Resident navigation">
        {navigation.map((item) => (
          <NavLink className={linkClasses} end={item.end} key={item.to} to={item.to}>{item.label}</NavLink>
        ))}
      </nav>

      <div className="border-t border-gray-800 p-4">
        <p className="truncate px-3 text-sm font-semibold">{user?.name || 'Resident'}</p>
        <p className="mt-1 truncate px-3 text-xs text-gray-400">{user?.email || 'Email not available'}</p>
        {logoutError && <p className="mt-3 rounded-lg bg-red-950 px-3 py-2 text-xs text-red-200" role="alert">{logoutError}</p>}
        <button
          className="mt-4 min-h-11 w-full rounded-lg border border-gray-700 px-3 text-left text-sm font-semibold text-gray-200 transition hover:border-white hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>
    </aside>
  );
}

// Shared resident shell. Refreshing bumps a counter used as the outlet key, so the current
// page remounts and re-runs its own effects. The sidebar is the desktop chrome; below `md`
// the pages keep their compact header and the fixed bottom navigation.
export default function ResidentLayout() {
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await waitForPageSettled();
  }, []);

  const { pullDistance, dragging, refreshing } = usePullToRefresh(refresh);

  return (
    <div className="min-h-screen bg-gray-50">
      {PULL_TO_REFRESH_ENABLED && (
        <PullToRefreshIndicator
          distance={pullDistance}
          dragging={dragging}
          refreshing={refreshing}
        />
      )}
      <ResidentSidebar />
      <div className="md:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet key={refreshKey} />
        </div>
      </div>
      <ResidentBottomNav />
    </div>
  );
}
