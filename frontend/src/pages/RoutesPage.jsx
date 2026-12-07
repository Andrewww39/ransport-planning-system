import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import SortableTh from '../components/SortableTh';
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

const ROUTE_STATUS_ORDER = {
  draft: 0,
  approved: 1,
  in_progress: 2,
  completed: 3,
  cancelled: 4,
  archived: 5,
};

export default function RoutesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [routes, setRoutes] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('desc');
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

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'status' ? 'asc' : 'desc');
    }
  };

  const sortedRoutes = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...routes].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'status') {
        cmp = (ROUTE_STATUS_ORDER[a.status] ?? 99) - (ROUTE_STATUS_ORDER[b.status] ?? 99);
      } else if (sortBy === 'planned_date') {
        cmp = String(a.planned_date || '').localeCompare(String(b.planned_date || ''));
      } else {
        cmp = Number(a[sortBy] ?? 0) - Number(b[sortBy] ?? 0);
      }
      if (cmp !== 0) return cmp * dir;
      return Number(b.id) - Number(a.id);
    });
  }, [routes, sortBy, sortDir]);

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

      <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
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
            className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
          />

          <div className="inline-flex items-center gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value;
                setSortBy(next);
                setSortDir(next === 'status' ? 'asc' : 'desc');
              }}
              aria-label={t('app.sortBy')}
              className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
            >
              <option value="id">{t('routes.sortDefault')}</option>
              <option value="status">{t('routes.sortStatus')}</option>
              <option value="planned_date">{t('routes.sortDate')}</option>
              <option value="total_distance_km">{t('routes.sortDistance')}</option>
              <option value="estimated_cost">{t('routes.sortCost')}</option>
              <option value="profit_margin_pct">{t('routes.sortMargin')}</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              title={sortDir === 'asc' ? t('app.sortAsc') : t('app.sortDesc')}
              className="p-2 rounded-md border border-[#CBD5D0] bg-white text-[#065F46] hover:bg-[#ECFDF5]"
            >
              {sortDir === 'asc' ? (
                <ArrowUp className="h-4 w-4" />
              ) : (
                <ArrowDown className="h-4 w-4" />
              )}
            </button>
          </div>

          {(statusFilter !== 'all' || dateFilter || sortBy !== 'id' || sortDir !== 'desc') && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setDateFilter('');
                setSortBy('id');
                setSortDir('desc');
              }}
              className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] hover:bg-[#F8FAF9]"
            >
              {t('app.reset')}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={loadRoutes}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#52605B] ${loading ? 'animate-spin' : ''}`} />
          {t('app.refresh')}
        </button>
      </div>

      <div className="bg-white border border-[#E2E8E5] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8FAF9] border-b border-[#E2E8E5] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('routes.colId')}</th>
                <SortableTh
                  label={t('routes.colDate')}
                  field="planned_date"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('routes.colVehicle')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colDriver')}</th>
                <th className="px-4 py-3 font-medium">{t('routes.colStops')}</th>
                <SortableTh
                  label={t('routes.colDistance')}
                  field="total_distance_km"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <SortableTh
                  label={t('routes.colCost')}
                  field="estimated_cost"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('routes.colRevenue')}</th>
                <SortableTh
                  label={t('routes.colMargin')}
                  field="profit_margin_pct"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <SortableTh
                  label={t('routes.colStatus')}
                  field="status"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[#52605B]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : sortedRoutes.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[#52605B]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                sortedRoutes.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAF9]">
                    <td
                      className={`px-4 py-3 font-medium ${
                        r.is_profitable ? 'text-[#0F1412]' : 'text-[#DC2626]'
                      }`}
                    >
                      #{r.id}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                      {r.planned_date}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-[#0F1412]">{r.plate_number}</span>
                      <span className="text-xs text-[#52605B] ml-2">
                        {r.model_name}
                        {r.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#52605B]">
                      {r.driver_id ? driverMap[r.driver_id] || `#${r.driver_id}` : t('vehicles.noDriver')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412]">{r.stops_count}</td>
                    <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                      {Number(r.total_distance_km).toFixed(1)} {t('app.km')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                      {formatMoney(r.estimated_cost)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                      {formatMoney(r.estimated_revenue)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          r.is_profitable ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {Number(r.profit_margin_pct).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                      {t(`dashboard.routeStatuses.${r.status}`, { defaultValue: r.status })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/routes/${r.id}`}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5D0] bg-white px-2.5 py-1 text-xs font-medium text-[#065F46] hover:bg-[#ECFDF5]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t('routes.openRoute')}
                        </Link>
                        {r.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            title={t('routes.deleteDraft')}
                            className="p-1.5 rounded border border-[#E2E8E5] text-[#DC2626] hover:bg-[#FEF2F2]"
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
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E2E8E5] rounded-lg p-6">
            <h2 className="text-base font-semibold text-[#0F1412] mb-2">
              {t('routes.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#52605B] mb-5">
              {t('routes.deleteConfirmText', { id: deleteTarget.id })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-[#CBD5D0] bg-white px-4 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9]"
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
