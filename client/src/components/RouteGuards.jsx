import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ResidentLayout from './ResidentLayout';

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-gray-50 px-6">
      <p className="text-sm font-medium text-gray-700" role="status">Checking your session…</p>
    </main>
  );
}

// Where an authenticated visitor belongs: admins to their portal, everyone else to the
// dashboard.
const destinationFor = (user) => (user.role === 'admin' ? '/admin' : '/dashboard');

export function PublicOnlyRoute() {
  const { loading, user } = useAuth();

  if (loading) return <LoadingScreen />;
  return user ? <Navigate to={destinationFor(user)} replace /> : <Outlet />;
}

export function ProtectedRoute({ adminOnly = false }) {
  const { loading, user } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  if (!adminOnly && user.role === 'admin') return <Navigate to="/admin" replace />;

  // AdminLayout supplies the whole chrome for `/admin/*`; nesting the resident shell here
  // would stack a second navigation over it. Residents get the shared sidebar layout.
  if (adminOnly) return <Outlet />;

  return <ResidentLayout />;
}
