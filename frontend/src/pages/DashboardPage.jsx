import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Upload,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';

function formatMoney(val) {
  return Number(val || 0).toLocaleString('uk-UA', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const [kpi, setKpi] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [kpiRes, routesRes] = await Promise.all([
        api.get('/analytics/kpi'),
        api.get('/routing/routes'),
      ]);
      setKpi(kpiRes.data);
      setRoutes(Array.isArray(routesRes.data) ? routesRes.data : []);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const cards = [
    {
      label: t('dashboard.newOrders'),
      value: kpi?.new_orders ?? 0,
      icon: Package,
    },
    {
      label: t('dashboard.unallocatedOrders'),
      value: kpi?.unallocated_orders ?? 0,
      icon: AlertTriangle,
    },
    {
      label: t('dashboard.activeRoutes'),
      value: kpi?.active_routes ?? 0,
      icon: RouteIcon,
    },
    {
      label: t('dashboard.availableVehicles'),
      value: kpi?.available_vehicles ?? 0,
      icon: Truck,
    },
    {
      label: t('dashboard.avgMargin'),
      value: `${Number(kpi?.avg_profit_margin_pct ?? 0).toFixed(1)}%`,
      icon: Percent,
    },
    {
      label: t('dashboard.plannedProfit'),
      value: `${formatMoney(kpi?.total_planned_profit)} ${t('app.currency')}`,
      icon: TrendingUp,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/orders"
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <Upload className="h-4 w-4 text-[#64748B]" />
            {t('dashboard.importOrders')}
          </Link>
          <Link
            to="/planning"
            className="inline-flex items-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A]"
          >
            <RouteIcon className="h-4 w-4" />
            {t('dashboard.runPlanning')}
          </Link>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#64748B] ${loading ? 'animate-spin' : ''}`} />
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
              className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-sm text-[#64748B]">{card.label}</p>
                <p className="mt-2 text-2xl font-semibold text-[#0F172A]">{card.value}</p>
              </div>
              <div className="p-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]">
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0]">
          <h2 className="text-base font-semibold text-[#0F172A]">{t('dashboard.recentRoutes')}</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('dashboard.colDate')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colVehicle')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colStops')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colDistance')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colCost')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colRevenue')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colMargin')}</th>
                <th className="px-4 py-3 font-medium">{t('dashboard.colStatus')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : routes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#64748B]">
                    {t('dashboard.noRoutes')}
                  </td>
                </tr>
              ) : (
                routes.slice(0, 15).map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 text-[#0F172A]">{r.planned_date}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-[#0F172A]">{r.plate_number}</span>
                      <span className="text-xs text-[#64748B] ml-2">
                        {r.model_name}
                        {r.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">{r.stops_count}</td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      {Number(r.total_distance_km).toFixed(1)} {t('app.km')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      {formatMoney(r.estimated_cost)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      {formatMoney(r.estimated_revenue)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          r.is_profitable ? 'text-[#0F172A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {Number(r.profit_margin_pct).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      {t(`dashboard.routeStatuses.${r.status}`, { defaultValue: r.status })}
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
