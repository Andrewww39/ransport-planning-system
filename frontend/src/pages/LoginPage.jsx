import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, LogIn, Truck } from 'lucide-react';
import { extractApiError } from '../api/client';
import { getHomePath, useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { t } = useTranslation();
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={getHomePath(user.role)} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedUser = await login(email, password);
      navigate(getHomePath(loggedUser.role), { replace: true });
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F8FAF9] flex items-center justify-center p-4">
      <section className="w-full max-w-md bg-white border border-[#E2E8E5] rounded-lg p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="p-2 rounded-md bg-[#065F46] text-white">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#0F1412]">{t('auth.loginTitle')}</h1>
            <p className="text-xs text-[#52605B]">{t('app.title')}</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.email')}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
              placeholder="user@logiflow.ua"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-[#0F1412]">
                {t('auth.password')}
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[#52605B] hover:text-[#0F1412]"
              >
                {t('auth.forgotLink')}
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? t('auth.signingIn') : t('auth.signIn')}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#E2E8E5] text-center text-sm text-[#52605B]">
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-medium text-[#065F46] hover:underline">
            {t('auth.registerLink')}
          </Link>
        </div>
      </section>
    </main>
  );
}
