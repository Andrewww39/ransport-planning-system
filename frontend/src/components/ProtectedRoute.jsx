import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { getHomePath, useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E8ECEB] dark:bg-[#0B0F0E] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#52605B] dark:text-[#94A39E]" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles?.length && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomePath(user.role)} replace />;
  }

  return children;
}
