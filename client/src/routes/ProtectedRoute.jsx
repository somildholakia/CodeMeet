import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { safeReturnTo } from '../lib/returnTo.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute() {
  const { pathname, search, hash } = useLocation();
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background" role="status" aria-label="Checking your session">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  if (!user) {
    const next = safeReturnTo(pathname + search + hash);
    return <Navigate to={next ? '/login?next=' + encodeURIComponent(next) : '/login'} replace />;
  }

  return <Outlet />;
}
