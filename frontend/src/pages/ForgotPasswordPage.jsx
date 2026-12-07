import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle2, Copy, KeyRound, Mail, Truck } from 'lucide-react';
import api, { extractApiError } from '../api/client';

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [demoToken, setDemoToken] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRequestToken = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      if (res.data?.reset_token) {
        setDemoToken(res.data.reset_token);
        setToken(res.data.reset_token);
      }
      setStep(2);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', { token, new_password: newPassword });
      setDone(true);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToken = async () => {
    if (!demoToken) return;
    await navigator.clipboard.writeText(demoToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="min-h-screen bg-[#F8FAF9] flex items-center justify-center p-4">
      <section className="w-full max-w-md bg-white border border-[#E2E8E5] rounded-lg p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="p-2 rounded-md bg-[#065F46] text-white">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#0F1412]">{t('auth.forgotTitle')}</h1>
            <p className="text-xs text-[#52605B]">{t('app.title')}</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {done ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-md border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-3 text-sm text-[#0F1412]">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-[#065F46]" />
              <span>{t('auth.resetSuccess')}</span>
            </div>
            <Link
              to="/login"
              className="w-full inline-flex items-center justify-center rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857]"
            >
              {t('auth.backToLogin')}
            </Link>
          </div>
        ) : step === 1 ? (
          <form onSubmit={handleRequestToken} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#0F1412] mb-1">
                {t('auth.email')}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@logiflow.ua"
                className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-60"
            >
              <Mail className="h-4 w-4" />
              {submitting ? t('auth.sending') : t('auth.requestReset')}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {demoToken && (
              <div className="rounded-md border border-[#E2E8E5] bg-[#F8FAF9] p-3 text-xs text-[#0F1412]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-[#52605B]">{t('auth.resetTokenNotice')}</span>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#065F46] hover:underline"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copied ? t('app.copied') : t('app.copy')}
                  </button>
                </div>
                <p className="font-mono break-all text-[#0F1412]">{demoToken}</p>
              </div>
            )}

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#0F1412] mb-1">
                  {t('auth.resetToken')}
                </label>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm font-mono text-[#0F1412] focus:border-[#065F46] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0F1412] mb-1">
                  {t('auth.newPassword')}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={64}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
                />
                <p className="mt-1 text-xs text-[#52605B]">{t('auth.passwordHint')}</p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? t('app.saving') : t('auth.resetPassword')}
              </button>
            </form>
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-[#E2E8E5] text-center text-sm text-[#52605B]">
          <Link to="/login" className="font-medium text-[#065F46] hover:underline">
            {t('auth.backToLogin')}
          </Link>
        </div>
      </section>
    </main>
  );
}
