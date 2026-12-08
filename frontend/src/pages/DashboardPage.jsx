import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  Package,
  Percent,
  RefreshCw,
  Route as RouteIcon,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api, { extractApiError } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import { formatMoney } from '../utils/format';

function MonthlyTooltip({ active, payload, t }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#131A18] px-3 py-2 text-xs shadow-sm space-y-1">
      <p className="font-semibold text-[#0F1412] dark:text-[#F1F5F3]">{item.label}</p>
      <p className="text-[#52605B] dark:text-[#94A39E]">
        {t('dashboard.chartRevenue')}:{' '}
        <span className="font-medium text-[#059669] dark:text-[#10B981]">
          {formatMoney(item.revenue)} {t('app.currency')}
        </span>
      </p>
      <p className="text-[#52605B] dark:text-[#94A39E]">
        {t('dashboard.chartProfit')}:{' '}
        <span
          className={`font-medium ${
            item.profit >= 0
              ? 'text-[#059669] dark:text-[#10B981]'
              : 'text-[#DC2626] dark:text-[#EF4444]'
          }`}
        >
          {formatMoney(item.profit)} {t('app.currency')}
        </span>
      </p>
      <p className="text-[#52605B] dark:text-[#94A39E]">
        {t('dashboard.chartRoutesCount')}:{' '}
        <span className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
          {item.routesCount}
        </span>
      </p>
    </div>
  );
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const [kpi, setKpi] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [minMargin, setMinMargin] = useState(15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [kpiRes, monthlyRes, settingsRes] = await Promise.all([
        api.get('/analytics/kpi'),
        api.get('/analytics/monthly-revenue'),
        api.get('/analytics/settings').catch(() => null),
      ]);
      setKpi(kpiRes.data);
      setMonthly(Array.isArray(monthlyRes.data) ? monthlyRes.data : []);
      if (settingsRes?.data?.min_profit_margin_pct != null) {
        setMinMargin(Number(settingsRes.data.min_profit_margin_pct));
      }
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const unallocatedCount = Number(kpi?.unallocated_orders ?? 0);
  const avgMargin = Number(kpi?.avg_profit_margin_pct ?? 0);
  const plannedProfit = Number(kpi?.total_planned_profit ?? 0);

  const cards = [
    {
      label: t('dashboard.newOrders'),
      value: kpi?.new_orders ?? 0,
      icon: Package,
      valueClass: 'text-[#0F1412] dark:text-[#F1F5F3]',
    },
    {
      label: t('dashboard.unallocatedOrders'),
      value: unallocatedCount,
      icon: AlertTriangle,
      valueClass:
        unallocatedCount === 0
          ? 'text-[#059669] dark:text-[#10B981]'
          : 'text-[#DC2626] dark:text-[#EF4444]',
    },
    {
      label: t('dashboard.activeRoutes'),
      value: kpi?.active_routes ?? 0,
      icon: RouteIcon,
      valueClass: 'text-[#0F1412] dark:text-[#F1F5F3]',
    },
    {
      label: t('dashboard.availableVehicles'),
      value: kpi?.available_vehicles ?? 0,
      icon: Truck,
      valueClass: 'text-[#0F1412] dark:text-[#F1F5F3]',
    },
    {
      label: t('dashboard.avgMargin'),
      value: `${avgMargin.toFixed(1)}%`,
      icon: Percent,
      valueClass:
        avgMargin >= minMargin
          ? 'text-[#059669] dark:text-[#10B981]'
          : 'text-[#DC2626] dark:text-[#EF4444]',
    },
    {
      label: t('dashboard.plannedProfit'),
      value: `${formatMoney(plannedProfit)} ${t('app.currency')}`,
      icon: TrendingUp,
      valueClass:
        plannedProfit > 0
          ? 'text-[#059669] dark:text-[#10B981]'
          : 'text-[#DC2626] dark:text-[#EF4444]',
    },
  ];

  const monthlyChartData = useMemo(() => {
    return monthly.map((item) => {
      const [year, mon] = String(item.month || '').split('-');
      const shortMonth = t(`dashboard.months.${mon}`, { defaultValue: mon || item.month });
      return {
        month: item.month,
        label: year ? `${shortMonth} ${year}` : shortMonth,
        revenue: Number(item.total_revenue || 0),
        profit: Number(item.total_profit || 0),
        routesCount: Number(item.routes_count || 0),
      };
    });
  }, [monthly, t]);

  const hasMonthlyData = monthlyChartData.some((m) => m.revenue > 0 || m.routesCount > 0);

  const orderStatusData = useMemo(() => {
    if (!kpi) return [];
    const raw = [
      { name: t('orders.statuses.new'), count: Number(kpi.new_orders ?? 0), fill: '#10B981' },
      {
        name: t('orders.statuses.assigned'),
        count: Number(kpi.assigned_orders ?? 0),
        fill: '#3B82F6',
      },
      {
        name: t('orders.statuses.unallocated'),
        count: Number(kpi.unallocated_orders ?? 0),
        fill: '#EF4444',
      },
      {
        name: t('orders.statuses.in_transit'),
        count: Number(kpi.in_transit_orders ?? 0),
        fill: '#F59E0B',
      },
      {
        name: t('orders.statuses.delivered'),
        count: Number(kpi.delivered_orders ?? 0),
        fill: '#64748B',
      },
    ];
    const total = raw.reduce((s, item) => s + item.count, 0);
    return raw.map((item) => ({
      ...item,
      pct: total > 0 ? Math.round((item.count / total) * 100) : 0,
    }));
  }, [kpi, t]);

  const pieSlices = useMemo(
    () => orderStatusData.filter((item) => item.count > 0),
    [orderStatusData]
  );

  const hasOrderCounts = pieSlices.length > 0;

  const gridStroke = isDark ? '#23302C' : '#D1D9D6';
  const tickColor = isDark ? '#94A39E' : '#52605B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#131A18' : '#FFFFFF',
    borderColor: isDark ? '#23302C' : '#D1D9D6',
    borderRadius: '6px',
    fontSize: '12px',
    color: isDark ? '#F1F5F3' : '#0F1412',
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#D1D9D6] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 text-[#52605B] dark:text-[#94A39E] ${loading ? 'animate-spin' : ''}`}
          />
          {t('app.refresh')}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-sm text-[#52605B] dark:text-[#94A39E]">{card.label}</p>
                <p className={`mt-2 text-2xl font-semibold ${card.valueClass}`}>{card.value}</p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] dark:bg-[#10B981]/10 border border-[#D1D9D6] dark:border-[#23302C] text-[#065F46] dark:text-[#10B981]">
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5">
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3] mb-4">
            {t('dashboard.monthlyRevenueTitle')}
          </h2>

          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B] dark:text-[#94A39E]">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              {t('app.loading')}
            </div>
          ) : !hasMonthlyData ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B] dark:text-[#94A39E]">
              {t('dashboard.noMonthlyData')}
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlyChartData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(6,95,70,0.06)' }}
                    content={<MonthlyTooltip t={t} />}
                  />
                  <Bar
                    dataKey="revenue"
                    name={t('dashboard.chartRevenue')}
                    fill={isDark ? '#10B981' : '#059669'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5">
          <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3] mb-4">
            {t('dashboard.ordersByStatusTitle')}
          </h2>

          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B] dark:text-[#94A39E]">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              {t('app.loading')}
            </div>
          ) : !hasOrderCounts ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B] dark:text-[#94A39E]">
              {t('dashboard.noOrdersData')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center min-h-[18rem]">
              <div className="sm:col-span-7 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieSlices}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={88}
                      paddingAngle={2}
                      stroke={isDark ? '#131A18' : '#FFFFFF'}
                      strokeWidth={2}
                    >
                      {pieSlices.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, name, props) => [
                        `${value} (${props?.payload?.pct ?? 0}%)`,
                        name,
                      ]}
                      contentStyle={tooltipStyle}
                      itemStyle={{ color: isDark ? '#F1F5F3' : '#0F1412' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="sm:col-span-5 space-y-2.5 text-sm">
                {orderStatusData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.fill }}
                      />
                      <span className="text-[#52605B] dark:text-[#94A39E] truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-medium text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
