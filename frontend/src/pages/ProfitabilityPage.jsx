import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Loader2,
  Percent,
  RefreshCw,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { formatMoney } from '../utils/format';

const CURRENT_STATUSES = ['draft', 'approved', 'in_progress', 'completed', 'cancelled'];

export default function ProfitabilityPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('current');

  const [currentDate, setCurrentDate] = useState('');
  const [currentStatus, setCurrentStatus] = useState('all');
  const [currentItems, setCurrentItems] = useState([]);
  const [loadingCurrent, setLoadingCurrent] = useState(true);

  const [archiveDate, setArchiveDate] = useState('');
  const [archiveItems, setArchiveItems] = useState([]);
  const [loadingArchive, setLoadingArchive] = useState(false);

  const [olderThanDays, setOlderThanDays] = useState('90');
  const [archiving, setArchiving] = useState(false);
  const [archiveResult, setArchiveResult] = useState(null);

  const [error, setError] = useState('');

  const loadCurrent = useCallback(async () => {
    setLoadingCurrent(true);
    setError('');
    try {
      const params = {};
      if (currentDate) params.planned_date = currentDate;
      if (currentStatus !== 'all') params.status = currentStatus;

      const res = await api.get('/analytics/profitability', { params });
      const list = Array.isArray(res.data) ? res.data : [];
      setCurrentItems(
        currentStatus === 'all' ? list.filter((r) => r.status !== 'archived') : list
      );
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoadingCurrent(false);
    }
  }, [currentDate, currentStatus, t]);

  const loadArchive = useCallback(async () => {
    setLoadingArchive(true);
    setError('');
    try {
      const params = {};
      if (archiveDate) params.planned_date = archiveDate;
      const res = await api.get('/analytics/archive', { params });
      setArchiveItems(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoadingArchive(false);
    }
  }, [archiveDate, t]);

  useEffect(() => {
    if (activeTab === 'current') {
      loadCurrent();
    } else {
      loadArchive();
    }
  }, [activeTab, loadCurrent, loadArchive]);

  const summary = useMemo(() => {
    const count = currentItems.length;
    const revenue = currentItems.reduce((s, r) => s + Number(r.estimated_revenue || 0), 0);
    const cost = currentItems.reduce((s, r) => s + Number(r.estimated_cost || 0), 0);
    const profit = currentItems.reduce((s, r) => s + Number(r.estimated_profit || 0), 0);
    const avgMargin =
      count > 0
        ? currentItems.reduce((s, r) => s + Number(r.profit_margin_pct || 0), 0) / count
        : 0;
    return { revenue, cost, profit, avgMargin };
  }, [currentItems]);

  const handleArchiveSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setArchiveResult(null);
    setArchiving(true);
    try {
      const res = await api.post('/analytics/archive', {
        older_than_days: Number(olderThanDays),
      });
      setArchiveResult(res.data);
      await loadArchive();
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setArchiving(false);
    }
  };

  const renderTable = (items, loading) => (
    <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
            <tr>
              <th className="px-4 py-3 font-medium">{t('profitability.colRoute')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colDate')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colVehicle')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colStops')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colDistance')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colCost')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colRevenue')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colProfit')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colMargin')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colStatus')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {loading ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-[#64748B]">
                  <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                  {t('app.loading')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-[#64748B]">
                  {t('app.noData')}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.route_id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      to={`/routes/${item.route_id}`}
                      className="text-[#1E293B] hover:underline"
                    >
                      #{item.route_id}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {item.planned_date}
                  </td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {item.plate_number}
                    {item.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                  </td>
                  <td className="px-4 py-3 text-[#0F172A]">{item.stops_count}</td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {Number(item.total_distance_km).toFixed(1)} {t('app.km')}
                  </td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {formatMoney(item.estimated_cost)} {t('app.currency')}
                  </td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {formatMoney(item.estimated_revenue)} {t('app.currency')}
                  </td>
                  <td
                    className={`px-4 py-3 font-medium whitespace-nowrap ${
                      Number(item.estimated_profit) < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                    }`}
                  >
                    {formatMoney(item.estimated_profit)} {t('app.currency')}
                  </td>
                  <td
                    className={`px-4 py-3 font-medium whitespace-nowrap ${
                      item.is_profitable ? 'text-[#0F172A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {Number(item.profit_margin_pct).toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                    {t(`dashboard.routeStatuses.${item.status}`, { defaultValue: item.status })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-md border border-[#E2E8F0] bg-white p-1">
        <button
          type="button"
          onClick={() => setActiveTab('current')}
          className={`px-4 py-1.5 rounded text-sm font-medium ${
            activeTab === 'current'
              ? 'bg-[#1E293B] text-white'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          {t('profitability.tabCurrent')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('archive')}
          className={`px-4 py-1.5 rounded text-sm font-medium ${
            activeTab === 'archive'
              ? 'bg-[#1E293B] text-white'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          {t('profitability.tabArchive')}
        </button>
      </div>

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

      {activeTab === 'current' ? (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={currentDate}
                onChange={(e) => setCurrentDate(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
              <select
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              >
                <option value="all">{t('routes.allStatuses')}</option>
                {CURRENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t(`dashboard.routeStatuses.${st}`)}
                  </option>
                ))}
              </select>
              {(currentDate || currentStatus !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentDate('');
                    setCurrentStatus('all');
                  }}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  {t('app.reset')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={loadCurrent}
              disabled={loadingCurrent}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#64748B] ${loadingCurrent ? 'animate-spin' : ''}`}
              />
              {t('app.refresh')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#64748B]">{t('profitability.totalRevenue')}</p>
                <p className="mt-1.5 text-xl font-semibold text-[#0F172A]">
                  {formatMoney(summary.revenue)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#64748B]">{t('profitability.totalCost')}</p>
                <p className="mt-1.5 text-xl font-semibold text-[#0F172A]">
                  {formatMoney(summary.cost)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#64748B]">{t('profitability.totalProfit')}</p>
                <p
                  className={`mt-1.5 text-xl font-semibold ${
                    summary.profit < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                  }`}
                >
                  {formatMoney(summary.profit)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#64748B]">{t('profitability.avgMargin')}</p>
                <p className="mt-1.5 text-xl font-semibold text-[#0F172A]">
                  {summary.avgMargin.toFixed(1)}%
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]">
                <Percent className="h-4 w-4" />
              </div>
            </div>
          </div>

          {renderTable(currentItems, loadingCurrent)}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#0F172A]">
              {t('profitability.archiveTitle')}
            </h2>

            {archiveResult && (
              <div className="flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A]">
                <CheckCircle2 className="h-4 w-4 text-[#1E293B]" />
                <span>
                  {t('profitability.archiveSuccess', {
                    routes: archiveResult.archived_routes,
                    orders: archiveResult.archived_orders,
                  })}
                </span>
              </div>
            )}

            <form onSubmit={handleArchiveSubmit} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-sm font-medium text-[#0F172A] mb-1">
                  {t('profitability.olderThanDays')}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={olderThanDays}
                  onChange={(e) => setOlderThanDays(e.target.value)}
                  className="w-40 rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={archiving}
                className="inline-flex items-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-60"
              >
                <Archive className="h-4 w-4" />
                {archiving ? t('profitability.archiving') : t('profitability.archiveBtn')}
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={archiveDate}
                onChange={(e) => setArchiveDate(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
              />
              {archiveDate && (
                <button
                  type="button"
                  onClick={() => setArchiveDate('')}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  {t('app.reset')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={loadArchive}
              disabled={loadingArchive}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#64748B] ${loadingArchive ? 'animate-spin' : ''}`}
              />
              {t('app.refresh')}
            </button>
          </div>

          {renderTable(archiveItems, loadingArchive)}
        </div>
      )}
    </div>
  );
}
