import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Truck, UserPlus } from 'lucide-react';
import { extractApiError } from '../api/client';
import { getHomePath, useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { t } = useTranslation();
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    key_code: '',
    email: '',
    full_name: '',
    phone: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={getHomePath(user.role)} replace />;
  }

  const updateField = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        phone: form.phone.trim() || null,
      };
      const createdUser = await register(payload);
      navigate(getHomePath(createdUser.role), { replace: true });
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
            <h1 className="text-lg font-semibold text-[#0F1412]">{t('auth.registerTitle')}</h1>
            <p className="text-xs text-[#52605B]">{t('app.title')}</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.keyCode')}
            </label>
            <input
              type="text"
              required
              value={form.key_code}
              onChange={updateField('key_code')}
              placeholder="LOGI-XXXX-XXXX"
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.email')}
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={updateField('email')}
              placeholder="user@logiflow.ua"
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.fullName')}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={form.full_name}
              onChange={updateField('full_name')}
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.phone')}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={updateField('phone')}
              placeholder="+380671000000"
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#0F1412] mb-1">
              {t('auth.password')}
            </label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={64}
              value={form.password}
              onChange={updateField('password')}
              className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#52605B]">{t('auth.passwordHint')}</p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? t('auth.creatingAccount') : t('auth.createAccount')}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#E2E8E5] text-center text-sm text-[#52605B]">
          {t('auth.hasAccount')}{' '}
          <Link to="/login" className="font-medium text-[#065F46] hover:underline">
            {t('auth.loginLink')}
          </Link>
        </div>
      </section>
    </main>
  );
}
