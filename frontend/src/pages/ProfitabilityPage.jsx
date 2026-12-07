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
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api, { extractApiError } from '../api/client';
import SortableTh from '../components/SortableTh';
import { formatMoney } from '../utils/format';

const CURRENT_STATUSES = ['draft', 'approved', 'in_progress', 'completed', 'cancelled'];

const ROUTE_STATUS_ORDER = {
  draft: 0,
  approved: 1,
  in_progress: 2,
  completed: 3,
  cancelled: 4,
  archived: 5,
};

function sortProfitabilityItems(items, sortBy, sortDir) {
  if (!sortBy) return items;
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'status') {
      cmp = (ROUTE_STATUS_ORDER[a.status] ?? 99) - (ROUTE_STATUS_ORDER[b.status] ?? 99);
    } else if (sortBy === 'planned_date') {
      cmp = String(a.planned_date || '').localeCompare(String(b.planned_date || ''));
    } else {
      cmp = Number(a[sortBy] ?? 0) - Number(b[sortBy] ?? 0);
    }
    if (cmp !== 0) return cmp * dir;
    return Number(b.route_id) - Number(a.route_id);
  });
}

export default function ProfitabilityPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('current');

  const [currentDate, setCurrentDate] = useState('');
  const [currentStatus, setCurrentStatus] = useState('all');
  const [currentItems, setCurrentItems] = useState([]);
  const [loadingCurrent, setLoadingCurrent] = useState(true);
  const [minMargin, setMinMargin] = useState(15);

  const [archiveDate, setArchiveDate] = useState('');
  const [archiveItems, setArchiveItems] = useState([]);
  const [loadingArchive, setLoadingArchive] = useState(false);

  const [sortBy, setSortBy] = useState('');
  const [sortDir, setSortDir] = useState('desc');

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

      const [res, settingsRes] = await Promise.all([
        api.get('/analytics/profitability', { params }),
        api.get('/analytics/settings').catch(() => null),
      ]);
      const list = Array.isArray(res.data) ? res.data : [];
      setCurrentItems(
        currentStatus === 'all' ? list.filter((r) => r.status !== 'archived') : list
      );
      if (settingsRes?.data?.min_profit_margin_pct != null) {
        setMinMargin(Number(settingsRes.data.min_profit_margin_pct));
      }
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

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'status' ? 'asc' : 'desc');
    }
  };

  const sortedCurrentItems = useMemo(
    () => sortProfitabilityItems(currentItems, sortBy, sortDir),
    [currentItems, sortBy, sortDir]
  );

  const sortedArchiveItems = useMemo(
    () => sortProfitabilityItems(archiveItems, sortBy, sortDir),
    [archiveItems, sortBy, sortDir]
  );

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

  const chartData = useMemo(() => {
    return currentItems
      .slice(0, 15)
      .reverse()
      .map((item) => ({
        name: `#${item.route_id}`,
        revenue: Number(item.estimated_revenue || 0),
        cost: Number(item.estimated_cost || 0),
        profit: Number(item.estimated_profit || 0),
        margin: Number(item.profit_margin_pct || 0),
      }));
  }, [currentItems]);

  const marginYMax = useMemo(() => {
    const maxVal = chartData.reduce((m, d) => Math.max(m, d.margin), minMargin);
    return Math.ceil(Math.max(maxVal, minMargin + 5) / 5) * 5;
  }, [chartData, minMargin]);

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
    <div className="bg-white border border-[#E2E8E5] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F8FAF9] border-b border-[#E2E8E5] text-[#52605B]">
            <tr>
              <th className="px-4 py-3 font-medium">{t('profitability.colRoute')}</th>
              <SortableTh
                label={t('profitability.colDate')}
                field="planned_date"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <th className="px-4 py-3 font-medium">{t('profitability.colVehicle')}</th>
              <th className="px-4 py-3 font-medium">{t('profitability.colStops')}</th>
              <SortableTh
                label={t('profitability.colDistance')}
                field="total_distance_km"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                label={t('profitability.colCost')}
                field="estimated_cost"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                label={t('profitability.colRevenue')}
                field="estimated_revenue"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                label={t('profitability.colProfit')}
                field="estimated_profit"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                label={t('profitability.colMargin')}
                field="profit_margin_pct"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                label={t('profitability.colStatus')}
                field="status"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8E5]">
            {loading ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-[#52605B]">
                  <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                  {t('app.loading')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-[#52605B]">
                  {t('app.noData')}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.route_id} className="hover:bg-[#F8FAF9]">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      to={`/routes/${item.route_id}`}
                      className="text-[#065F46] hover:underline"
                    >
                      #{item.route_id}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                    {item.planned_date}
                  </td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                    {item.plate_number}
                    {item.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                  </td>
                  <td className="px-4 py-3 text-[#0F1412]">{item.stops_count}</td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                    {Number(item.total_distance_km).toFixed(1)} {t('app.km')}
                  </td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                    {formatMoney(item.estimated_cost)} {t('app.currency')}
                  </td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
                    {formatMoney(item.estimated_revenue)} {t('app.currency')}
                  </td>
                  <td
                    className={`px-4 py-3 font-medium whitespace-nowrap ${
                      Number(item.estimated_profit) <= 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                    }`}
                  >
                    {formatMoney(item.estimated_profit)} {t('app.currency')}
                  </td>
                  <td
                    className={`px-4 py-3 font-medium whitespace-nowrap ${
                      item.is_profitable ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {Number(item.profit_margin_pct).toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-[#0F1412] whitespace-nowrap">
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
      <div className="inline-flex rounded-md border border-[#E2E8E5] bg-white p-1">
        <button
          type="button"
          onClick={() => setActiveTab('current')}
          className={`px-4 py-1.5 rounded text-sm font-medium ${
            activeTab === 'current'
              ? 'bg-[#065F46] text-white'
              : 'text-[#52605B] hover:text-[#0F1412]'
          }`}
        >
          {t('profitability.tabCurrent')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('archive')}
          className={`px-4 py-1.5 rounded text-sm font-medium ${
            activeTab === 'archive'
              ? 'bg-[#065F46] text-white'
              : 'text-[#52605B] hover:text-[#0F1412]'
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
          <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={currentDate}
                onChange={(e) => setCurrentDate(e.target.value)}
                className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
              />
              <select
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
                className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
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
                  className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] hover:bg-[#F8FAF9]"
                >
                  {t('app.reset')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={loadCurrent}
              disabled={loadingCurrent}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#52605B] ${loadingCurrent ? 'animate-spin' : ''}`}
              />
              {t('app.refresh')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#52605B]">{t('profitability.totalRevenue')}</p>
                <p className="mt-1.5 text-xl font-semibold text-[#0F1412]">
                  {formatMoney(summary.revenue)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] border border-[#E2E8E5] text-[#065F46]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#52605B]">{t('profitability.totalCost')}</p>
                <p className="mt-1.5 text-xl font-semibold text-[#0F1412]">
                  {formatMoney(summary.cost)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] border border-[#E2E8E5] text-[#065F46]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#52605B]">{t('profitability.totalProfit')}</p>
                <p
                  className={`mt-1.5 text-xl font-semibold ${
                    summary.profit <= 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                  }`}
                >
                  {formatMoney(summary.profit)} {t('app.currency')}
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] border border-[#E2E8E5] text-[#065F46]">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex items-start justify-between">
              <div>
                <p className="text-sm text-[#52605B]">{t('profitability.avgMargin')}</p>
                <p
                  className={`mt-1.5 text-xl font-semibold ${
                    summary.avgMargin >= minMargin ? 'text-[#059669]' : 'text-[#DC2626]'
                  }`}
                >
                  {summary.avgMargin.toFixed(1)}%
                </p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] border border-[#E2E8E5] text-[#065F46]">
                <Percent className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E2E8E5] rounded-lg p-5">
              <h2 className="text-base font-semibold text-[#0F1412] mb-4">
                {t('profitability.financeChartTitle')}
              </h2>
              {loadingCurrent ? (
                <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  {t('app.loading')}
                </div>
              ) : chartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
                  {t('app.noData')}
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: '#52605B', fontSize: 12 }}
                        axisLine={{ stroke: '#E2E8E5' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: '#52605B', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value, name) => [
                          `${formatMoney(value)} ${t('app.currency')}`,
                          name,
                        ]}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E2E8E5',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <ReferenceLine y={0} stroke="#E2E8E5" />
                      <Bar
                        dataKey="revenue"
                        name={t('profitability.chartRevenue')}
                        fill="#065F46"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                      />
                      <Bar
                        dataKey="cost"
                        name={t('profitability.chartCost')}
                        fill="#111315"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                      />
                      <Bar
                        dataKey="profit"
                        name={t('profitability.chartProfit')}
                        fill="#10B981"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                      >
                        {chartData.map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={entry.profit < 0 ? '#DC2626' : '#10B981'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8E5] rounded-lg p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-semibold text-[#0F1412]">
                  {t('profitability.marginChartTitle')}
                </h2>
                <span className="text-xs font-medium text-[#DC2626]">
                  {t('profitability.minThreshold', { pct: minMargin.toFixed(1) })}
                </span>
              </div>
              {loadingCurrent ? (
                <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  {t('app.loading')}
                </div>
              ) : chartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
                  {t('app.noData')}
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: '#52605B', fontSize: 12 }}
                        axisLine={{ stroke: '#E2E8E5' }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[
                          (dataMin) => Math.min(0, Math.floor(dataMin / 5) * 5),
                          marginYMax,
                        ]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: '#52605B', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value) => [
                          `${Number(value).toFixed(1)}%`,
                          t('profitability.chartMargin'),
                        ]}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E2E8E5',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <ReferenceLine y={0} stroke="#E2E8E5" />
                      <ReferenceLine
                        y={minMargin}
                        stroke="#DC2626"
                        strokeDasharray="5 5"
                        strokeWidth={1.5}
                      />
                      <Bar dataKey="margin" radius={[4, 4, 0, 0]} maxBarSize={36}>
                        {chartData.map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={entry.margin >= minMargin ? '#065F46' : '#DC2626'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {renderTable(sortedCurrentItems, loadingCurrent)}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8E5] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#0F1412]">
              {t('profitability.archiveTitle')}
            </h2>

            {archiveResult && (
              <div className="flex items-center gap-2 rounded-md border border-[#059669]/30 bg-[#ECFDF5] px-3 py-2 text-sm text-[#064E3B]">
                <CheckCircle2 className="h-4 w-4 text-[#065F46]" />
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
                <label className="block text-sm font-medium text-[#0F1412] mb-1">
                  {t('profitability.olderThanDays')}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={olderThanDays}
                  onChange={(e) => setOlderThanDays(e.target.value)}
                  className="w-40 rounded-md border border-[#CBD5D0] px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={archiving}
                className="inline-flex items-center gap-2 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-60"
              >
                <Archive className="h-4 w-4" />
                {archiving ? t('profitability.archiving') : t('profitability.archiveBtn')}
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#E2E8E5] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={archiveDate}
                onChange={(e) => setArchiveDate(e.target.value)}
                className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] focus:border-[#065F46] focus:outline-none"
              />
              {archiveDate && (
                <button
                  type="button"
                  onClick={() => setArchiveDate('')}
                  className="rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm text-[#0F1412] hover:bg-[#F8FAF9]"
                >
                  {t('app.reset')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={loadArchive}
              disabled={loadingArchive}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#52605B] ${loadingArchive ? 'animate-spin' : ''}`}
              />
              {t('app.refresh')}
            </button>
          </div>

          {renderTable(sortedArchiveItems, loadingArchive)}
        </div>
      )}
    </div>
  );
}
