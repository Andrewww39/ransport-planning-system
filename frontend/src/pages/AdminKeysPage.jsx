import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Check, Copy, KeyRound, Loader2, Plus, Trash2, X } from 'lucide-react';
import api, { extractApiError } from '../api/client';

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('uk-UA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminKeysPage() {
  const { t } = useTranslation();
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [targetRole, setTargetRole] = useState('driver');
  const [expiresHours, setExpiresHours] = useState(48);
  const [creating, setCreating] = useState(false);
  const [lastKey, setLastKey] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = statusFilter !== 'all' ? { status_filter: statusFilter } : {};
      const res = await api.get('/admin/keys', { params });
      setKeys(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, t]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const res = await api.post('/admin/keys', {
        target_role: targetRole,
        expires_in_hours: Number(expiresHours),
      });
      setLastKey(res.data.key_code);
      await fetchKeys();
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (code, id) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDelete = async (keyId) => {
    setError('');
    try {
      await api.delete(`/admin/keys/${keyId}`);
      setKeys((prev) => prev.filter((k) => k.id !== keyId));
    } catch (err) {
      setError(extractApiError(err, t));
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="p-0.5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#D1D9D6] dark:border-[#23302C]">
          <KeyRound className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
            {t('adminKeys.generateTitle')}
          </h2>
        </div>

        <form onSubmit={handleGenerate} className="flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="sm:w-56">
            <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
              {t('adminKeys.targetRole')}
            </label>
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
            >
              <option value="driver">{t('roles.driver')}</option>
              <option value="dispatcher">{t('roles.dispatcher')}</option>
              <option value="admin">{t('roles.admin')}</option>
            </select>
          </div>

          <div className="sm:w-48">
            <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
              {t('adminKeys.expiresHours')}
            </label>
            <input
              type="number"
              min={1}
              max={720}
              required
              value={expiresHours}
              onChange={(e) => setExpiresHours(e.target.value)}
              className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {t('adminKeys.generateBtn')}
          </button>
        </form>

        {lastKey && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] px-4 py-2.5 text-sm">
            <div>
              <span className="text-[#52605B] dark:text-[#94A39E] mr-2">
                {t('adminKeys.generatedNotice')}
              </span>
              <span className="font-mono font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {lastKey}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(lastKey, 'latest')}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-1 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
            >
              {copiedId === 'latest' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedId === 'latest' ? t('app.copied') : t('app.copy')}
            </button>
          </div>
        )}
      </section>

      <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
            {t('adminKeys.title')}
          </h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-1.5 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          >
            <option value="all">{t('adminKeys.allStatuses')}</option>
            <option value="active">{t('adminKeys.statuses.active')}</option>
            <option value="used">{t('adminKeys.statuses.used')}</option>
            <option value="expired">{t('adminKeys.statuses.expired')}</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F4F7F6] dark:bg-[#0E1412] border-b border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('adminKeys.colKey')}</th>
                <th className="px-4 py-3 font-medium">{t('adminKeys.colRole')}</th>
                <th className="px-4 py-3 font-medium">{t('adminKeys.colStatus')}</th>
                <th className="px-4 py-3 font-medium">{t('adminKeys.colExpires')}</th>
                <th className="px-4 py-3 font-medium">{t('adminKeys.colCreated')}</th>
                <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : keys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                keys.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                    <td className="px-4 py-3 font-mono font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                      <div className="inline-flex items-center gap-2">
                        <span>{item.key_code}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.key_code, item.id)}
                          title={t('app.copy')}
                          className="p-1 rounded text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">
                      {t(`roles.${item.target_role}`)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-sm font-medium ${
                          item.status === 'expired'
                            ? 'text-[#DC2626] dark:text-[#EF4444]'
                            : 'text-[#0F1412] dark:text-[#F1F5F3]'
                        }`}
                      >
                        {t(`adminKeys.statuses.${item.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#52605B] dark:text-[#94A39E]">
                      {formatDateTime(item.expires_at)}
                    </td>
                    <td className="px-4 py-3 text-[#52605B] dark:text-[#94A39E]">
                      {formatDateTime(item.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!item.is_used && (
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          title={t('app.delete')}
                          className="p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
