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
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api, { extractApiError } from '../api/client';
import { formatMoney } from '../utils/format';

export default function DashboardPage() {
  const { t } = useTranslation();
  const [kpi, setKpi] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [minMargin, setMinMargin] = useState(15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [kpiRes, routesRes, settingsRes] = await Promise.all([
        api.get('/analytics/kpi'),
        api.get('/routing/routes'),
        api.get('/analytics/settings').catch(() => null),
      ]);
      setKpi(kpiRes.data);
      setRoutes(Array.isArray(routesRes.data) ? routesRes.data : []);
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
      valueClass: 'text-[#0F1412]',
    },
    {
      label: t('dashboard.unallocatedOrders'),
      value: unallocatedCount,
      icon: AlertTriangle,
      valueClass: unallocatedCount === 0 ? 'text-[#059669]' : 'text-[#DC2626]',
    },
    {
      label: t('dashboard.activeRoutes'),
      value: kpi?.active_routes ?? 0,
      icon: RouteIcon,
      valueClass: 'text-[#0F1412]',
    },
    {
      label: t('dashboard.availableVehicles'),
      value: kpi?.available_vehicles ?? 0,
      icon: Truck,
      valueClass: 'text-[#0F1412]',
    },
    {
      label: t('dashboard.avgMargin'),
      value: `${avgMargin.toFixed(1)}%`,
      icon: Percent,
      valueClass: avgMargin >= minMargin ? 'text-[#059669]' : 'text-[#DC2626]',
    },
    {
      label: t('dashboard.plannedProfit'),
      value: `${formatMoney(plannedProfit)} ${t('app.currency')}`,
      icon: TrendingUp,
      valueClass: plannedProfit > 0 ? 'text-[#059669]' : 'text-[#DC2626]',
    },
  ];

  const orderStatusData = useMemo(() => {
    if (!kpi) return [];
    return [
      { name: t('orders.statuses.new'), count: Number(kpi.new_orders ?? 0), fill: '#065F46' },
      { name: t('orders.statuses.assigned'), count: Number(kpi.assigned_orders ?? 0), fill: '#059669' },
      {
        name: t('orders.statuses.unallocated'),
        count: Number(kpi.unallocated_orders ?? 0),
        fill: '#DC2626',
      },
      {
        name: t('orders.statuses.in_transit'),
        count: Number(kpi.in_transit_orders ?? 0),
        fill: '#0D1110',
      },
      {
        name: t('orders.statuses.delivered'),
        count: Number(kpi.delivered_orders ?? 0),
        fill: '#52605B',
      },
    ];
  }, [kpi, t]);

  const hasOrderCounts = orderStatusData.some((item) => item.count > 0);

  const routeFinanceData = useMemo(() => {
    return routes
      .slice(0, 10)
      .reverse()
      .map((r) => ({
        name: `#${r.id}`,
        revenue: Number(r.estimated_revenue || 0),
        cost: Number(r.estimated_cost || 0),
      }));
  }, [routes]);

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] bg-white px-3 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#52605B] ${loading ? 'animate-spin' : ''}`} />
          {t('app.refresh')}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]">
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
              className="bg-white border border-[#E2E8E5] rounded-lg p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-sm text-[#52605B]">{card.label}</p>
                <p className={`mt-2 text-2xl font-semibold ${card.valueClass}`}>{card.value}</p>
              </div>
              <div className="p-2 rounded-md bg-[#ECFDF5] border border-[#E2E8E5] text-[#065F46]">
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8E5] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0F1412] mb-4">
            {t('dashboard.ordersByStatusTitle')}
          </h2>

          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              {t('app.loading')}
            </div>
          ) : !hasOrderCounts ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
              {t('dashboard.noOrdersData')}
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={orderStatusData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#52605B', fontSize: 12 }}
                    axisLine={{ stroke: '#E2E8E5' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#52605B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [value, t('dashboard.chartCount')]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8E5',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {orderStatusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8E5] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0F1412] mb-4">
            {t('dashboard.routesFinancialsTitle')}
          </h2>

          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              {t('app.loading')}
            </div>
          ) : routeFinanceData.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-[#52605B]">
              {t('dashboard.noRoutes')}
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={routeFinanceData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                >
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
                  <Bar
                    dataKey="revenue"
                    name={t('dashboard.chartRevenue')}
                    fill="#065F46"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="cost"
                    name={t('dashboard.chartCost')}
                    fill="#111315"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
