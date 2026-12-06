import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ExternalLink, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney } from '../utils/format';

const ROUTE_STATUSES = [
  'draft',
  'approved',
  'in_progress',
  'completed',
  'cancelled',
  'archived',
];

export default function RoutesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [routes, setRoutes] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadRoutes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (dateFilter) params.planned_date = dateFilter;

      const [routesRes, driverList] = await Promise.all([
        api.get('/routing/routes', { params }),
        fetchDrivers(user?.role),
      ]);
      setRoutes(Array.isArray(routesRes.data) ? routesRes.data : []);
      setDrivers(driverList);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFilter, user?.role, t]);

  useEffect(() => {
    loadRoutes();
  }, [loadRoutes]);

  const driverMap = useMemo(() => {
    const map = {};
    drivers.forEach((d) => {
      map[d.id] = d.full_name;
    });
    return map;
  }, [drivers]);

  const handleDeleteDraft = async () => {
    if (!deleteTarget) return;
    setError('');
    setDeleting(true);
    try {
      await api.delete(`/routing/routes/${deleteTarget.id}`);
      setRoutes((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(extractApiError(err, t));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="p-0.5 hover:opacity-80">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
          >
            <option value="all">{t('routes.allStatuses')}</option>
            {ROUTE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t(`dashboard.routeStatuses.${st}`)}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label={t('routes.filterDate')}
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
          />

          {(statusFilter !== 'all' || dateFilter) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setDateFilter('');
              }}
              className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              {t('app.reset')}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={loadRoutes}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#64748B] ${loading ? 'animate-spin' : ''}`} />
          {t('app.refresh')}
        </button>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('routes.colId')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colDate')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colVehicle')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colDriver')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colStops')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colDistance')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colCost')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colRevenue')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colMargin')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colStatus')}</th>
                <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : routes.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[#64748B]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                routes.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC]">
                    <td
                      className={`px-4 py-3 font-medium ${
                        r.is_profitable ? 'text-[#0F172A]' : 'text-[#DC2626]'
                      }`}
                    >
                      #{r.id}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {r.planned_date}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-[#0F172A]">{r.plate_number}</span>
                      <span className="text-xs text-[#64748B] ml-2">
                        {r.model_name}
                        {r.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {r.driver_id ? driverMap[r.driver_id] || `#${r.driver_id}` : t('vehicles.noDriver')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">{r.stops_count}</td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {Number(r.total_distance_km).toFixed(1)} {t('app.km')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {formatMoney(r.estimated_cost)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {formatMoney(r.estimated_revenue)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          r.is_profitable ? 'text-[#0F172A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {Number(r.profit_margin_pct).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {t(`dashboard.routeStatuses.${r.status}`, { defaultValue: r.status })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/routes/${r.id}`}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t('routes.openRoute')}
                        </Link>
                        {r.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            title={t('routes.deleteDraft')}
                            className="p-1.5 rounded border border-[#E2E8F0] text-[#DC2626] hover:bg-[#FEF2F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h2 className="text-base font-semibold text-[#0F172A] mb-2">
              {t('routes.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#64748B] mb-5">
              {t('routes.deleteConfirmText', { id: deleteTarget.id })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteDraft}
                className="rounded-md bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {t('app.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
