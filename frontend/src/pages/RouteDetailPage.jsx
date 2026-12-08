import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Clock,
  GripVertical,
  Loader2,
  Navigation,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import RouteMap from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney, formatTime } from '../utils/format';

function formatDuration(totalMin, t) {
  const mins = Math.max(0, Math.round(Number(totalMin || 0)));
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hours === 0) return `${rest} ${t('app.min')}`;
  if (rest === 0) return `${hours} ${t('app.hour')}`;
  return `${hours} ${t('app.hour')} ${rest} ${t('app.min')}`;
}

export default function RouteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();

  const [route, setRoute] = useState(null);
  const [settings, setSettings] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState('');

  const [editableStops, setEditableStops] = useState([]);
  const [stopsDirty, setStopsDirty] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [vipDialogOpen, setVipDialogOpen] = useState(false);
  const [vipMessage, setVipMessage] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const applyRouteData = useCallback((data) => {
    setRoute(data);
    setEditableStops(Array.isArray(data?.stops) ? data.stops : []);
    setStopsDirty(false);
    setSelectedDriverId(data?.driver_id ? String(data.driver_id) : '');
  }, []);

  const loadRoute = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [routeRes, settingsRes, vehiclesRes, driverList] = await Promise.all([
        api.get(`/routing/routes/${id}`),
        api.get('/analytics/settings'),
        api.get('/vehicles/'),
        fetchDrivers(user?.role),
      ]);
      applyRouteData(routeRes.data);
      setSettings(settingsRes.data);
      setVehicles(Array.isArray(vehiclesRes.data) ? vehiclesRes.data : []);
      setDrivers(driverList);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [id, user?.role, applyRouteData, t]);

  useEffect(() => {
    loadRoute();
  }, [loadRoute]);

  const selectableVehicles = useMemo(() => {
    if (!route) return [];
    return vehicles.filter(
      (v) => v.status === 'available' || v.id === route.vehicle_id
    );
  }, [vehicles, route]);

  const currentVehicle = useMemo(
    () => vehicles.find((v) => v.id === route?.vehicle_id) || null,
    [vehicles, route]
  );

  const totalWeight = useMemo(
    () => editableStops.reduce((s, st) => s + Number(st.weight_kg || 0), 0),
    [editableStops]
  );
  const totalVolume = useMemo(
    () => editableStops.reduce((s, st) => s + Number(st.volume_m3 || 0), 0),
    [editableStops]
  );

  const handleVehicleChange = async (nextVehicleId) => {
    if (!route || Number(nextVehicleId) === route.vehicle_id) return;
    setError('');
    setNotice('');
    setBusyAction('vehicle');
    try {
      const res = await api.patch(`/routing/routes/${route.id}/vehicle`, {
        vehicle_id: Number(nextVehicleId),
      });
      applyRouteData(res.data);
      setNotice(t('routeDetail.vehicleUpdated'));
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setBusyAction('');
    }
  };

  const handleApprove = async (forceApprove = false) => {
    if (!route) return;
    setError('');
    setNotice('');
    setBusyAction('approve');
    try {
      const res = await api.post(`/routing/routes/${route.id}/approve`, {
        driver_id: selectedDriverId ? Number(selectedDriverId) : null,
        force_approve: forceApprove,
      });
      applyRouteData(res.data);
      setVipDialogOpen(false);
      setNotice(t('routeDetail.routeApproved'));
    } catch (err) {
      const status = err?.response?.status;
      const rawDetail = String(err?.response?.data?.detail || '');
      if (!forceApprove && status === 400 && rawDetail.includes('force_approve')) {
        setVipMessage(rawDetail);
        setVipDialogOpen(true);
      } else {
        setVipDialogOpen(false);
        setError(extractApiError(err, t));
      }
    } finally {
      setBusyAction('');
    }
  };

  const handleDeleteDraft = async () => {
    if (!route) return;
    setError('');
    setBusyAction('delete');
    try {
      await api.delete(`/routing/routes/${route.id}`);
      navigate('/routes', { replace: true });
    } catch (err) {
      setError(extractApiError(err, t));
      setDeleteDialogOpen(false);
    } finally {
      setBusyAction('');
    }
  };

  const handleArchiveRoute = async () => {
    if (!route) return;
    setError('');
    setNotice('');
    setBusyAction('archive');
    try {
      const res = await api.post(`/routing/routes/${route.id}/archive`);
      applyRouteData(res.data);
      setNotice(t('routeDetail.routeArchived'));
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setBusyAction('');
    }
  };

  const moveStop = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= editableStops.length || fromIdx === toIdx) return;
    const next = [...editableStops];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setEditableStops(next);
    setStopsDirty(true);
  };

  const removeStop = (orderId) => {
    if (editableStops.length <= 1) return;
    setEditableStops((prev) => prev.filter((s) => s.order_id !== orderId));
    setStopsDirty(true);
  };

  const handleSaveStops = async () => {
    if (!route || editableStops.length === 0) return;
    setError('');
    setNotice('');
    setBusyAction('stops');
    try {
      const res = await api.patch(`/routing/routes/${route.id}/stops`, {
        order_ids: editableStops.map((s) => s.order_id),
      });
      applyRouteData(res.data);
      setNotice(t('routeDetail.stopsUpdated'));
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setBusyAction('');
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
        <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
        {t('app.loading')}
      </div>
    );
  }

  if (!route) {
    return (
      <div className="space-y-4">
        <Link
          to="/routes"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#065F46] dark:text-[#10B981] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('routeDetail.backToRoutes')}
        </Link>
        {error && (
          <div className="flex items-center gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  }

  const isDraft = route.status === 'draft';
  const canArchive = route.status === 'completed' || route.status === 'cancelled';
  const fin = route.financials;
  const depot = {
    lat: settings?.depot_lat,
    lon: settings?.depot_lon,
    address: settings?.depot_address || '',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/routes"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D1D9D6] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-1.5 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
          >
            <ArrowLeft className="h-4 w-4 text-[#52605B] dark:text-[#94A39E]" />
            {t('app.back')}
          </Link>
          <h2 className="text-lg font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
            {t('routeDetail.routeHeader', { id: route.id })}
          </h2>
          <span className="inline-flex items-center rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-white dark:bg-[#131A18] px-2.5 py-1 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm">
            {route.planned_date} · {t(`dashboard.routeStatuses.${route.status}`)}
          </span>
        </div>

        {canArchive && (
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={handleArchiveRoute}
            className="inline-flex items-center gap-2 rounded-md border border-[#D1D9D6] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3.5 py-1.5 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-60"
          >
            {busyAction === 'archive' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            )}
            {busyAction === 'archive'
              ? t('routeDetail.archiving')
              : t('routeDetail.archiveBtn')}
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-4 py-3 text-sm text-[#DC2626] dark:text-[#EF4444]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="p-0.5 hover:opacity-80">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#059669]/30 dark:border-[#10B981]/40 bg-[#ECFDF5] dark:bg-[#10B981]/10 px-4 py-3 text-sm text-[#064E3B] dark:text-[#10B981]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="p-0.5 text-[#52605B] dark:text-[#94A39E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-3">
            <RouteMap depot={depot} stops={editableStops} geometry={route.geometry} />
          </div>

          <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('routeDetail.financialBreakdownTitle')}
            </h3>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
              <div className="flex justify-between py-1 border-b border-[#D1D9D6] dark:border-[#23302C]">
                <dt className="text-[#52605B] dark:text-[#94A39E]">{t('routeDetail.fuelCost')}</dt>
                <dd className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                  {formatMoney(fin?.fuel_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#D1D9D6] dark:border-[#23302C]">
                <dt className="text-[#52605B] dark:text-[#94A39E]">
                  {t('routeDetail.amortizationCost')}
                </dt>
                <dd className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                  {formatMoney(fin?.amortization_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#D1D9D6] dark:border-[#23302C]">
                <dt className="text-[#52605B] dark:text-[#94A39E]">{t('routeDetail.driverCost')}</dt>
                <dd className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                  {formatMoney(fin?.driver_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#D1D9D6] dark:border-[#23302C]">
                <dt className="text-[#52605B] dark:text-[#94A39E]">{t('routeDetail.revenue')}</dt>
                <dd className="font-semibold text-[#065F46] dark:text-[#10B981]">
                  {formatMoney(fin?.estimated_revenue)} {t('app.currency')}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="xl:col-span-5 space-y-4">
          <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 space-y-4">
            <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('routeDetail.keyMetricsTitle')}
            </h3>

            {!route.is_profitable && (
              <div className="flex items-center gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#EF4444]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t('routeDetail.lowMarginWarning')}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-[#52605B] dark:text-[#94A39E]">
                  <Navigation className="h-3.5 w-3.5 text-[#065F46] dark:text-[#10B981]" />
                  <span>{t('routeDetail.distanceLabel')}</span>
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                  {Number(route.total_distance_km).toFixed(1)}{' '}
                  <span className="text-sm font-medium text-[#52605B] dark:text-[#94A39E]">
                    {t('app.km')}
                  </span>
                </p>
              </div>

              <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-[#52605B] dark:text-[#94A39E]">
                  <Clock className="h-3.5 w-3.5 text-[#065F46] dark:text-[#10B981]" />
                  <span>{t('routeDetail.durationLabel')}</span>
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                  {formatDuration(route.estimated_duration_min, t)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1 border-t border-[#D1D9D6] dark:border-[#23302C]">
              <div>
                <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                  {t('routeDetail.netProfit')}
                </p>
                <p
                  className={`mt-1 text-base font-semibold ${
                    Number(fin?.estimated_profit || 0) <= 0
                      ? 'text-[#DC2626] dark:text-[#EF4444]'
                      : 'text-[#059669] dark:text-[#10B981]'
                  }`}
                >
                  {formatMoney(fin?.estimated_profit)} {t('app.currency')}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                  {t('routeDetail.totalCost')}
                </p>
                <p className="mt-1 text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                  {formatMoney(fin?.estimated_cost)} {t('app.currency')}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                  {t('routeDetail.margin')}
                </p>
                <p
                  className={`mt-1 text-base font-semibold ${
                    route.is_profitable
                      ? 'text-[#059669] dark:text-[#10B981]'
                      : 'text-[#DC2626] dark:text-[#EF4444]'
                  }`}
                >
                  {Number(route.profit_margin_pct).toFixed(1)}%
                </p>
              </div>
            </div>
          </section>

          {isDraft && (
            <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 space-y-3.5">
              <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {t('routeDetail.draftControlsTitle')}
              </h3>

              <div>
                <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                  {t('routeDetail.vehicleLabel')}
                </label>
                <select
                  value={route.vehicle_id}
                  disabled={busyAction === 'vehicle'}
                  onChange={(e) => handleVehicleChange(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none disabled:opacity-60"
                >
                  {selectableVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate_number} — {v.model_name} ({v.max_weight_kg} {t('app.kg')})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                  {t('routeDetail.driverLabel')}
                </label>
                <select
                  value={selectedDriverId}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                >
                  <option value="">{t('vehicles.noDriver')}</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleApprove(false)}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
                >
                  {busyAction === 'approve' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busyAction === 'approve'
                    ? t('routeDetail.approving')
                    : t('routeDetail.approveBtn')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setDeleteDialogOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-white dark:bg-[#0E1412] px-3 py-2 text-sm font-medium text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  {t('routeDetail.deleteDraftBtn')}
                </button>
              </div>
            </section>
          )}

          <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {t('routeDetail.stopsTitle')} ({editableStops.length})
              </h3>
              <span className="text-xs text-[#52605B] dark:text-[#94A39E]">
                {t('routeDetail.capacityLabel')}: {totalWeight.toFixed(0)}
                {currentVehicle ? `/${currentVehicle.max_weight_kg}` : ''} {t('app.kg')} ·{' '}
                {totalVolume.toFixed(1)}
                {currentVehicle ? `/${currentVehicle.max_volume_m3}` : ''} {t('app.m3')}
              </span>
            </div>

            <div className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
              {editableStops.map((stop, idx) => (
                <div
                  key={stop.order_id}
                  draggable={isDraft}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    if (isDraft) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (isDraft && dragIndex !== null) {
                      moveStop(dragIndex, idx);
                      setDragIndex(null);
                    }
                  }}
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-[#F4F7F6] dark:hover:bg-[#192320]"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isDraft && (
                      <GripVertical className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] mt-0.5 shrink-0 cursor-grab" />
                    )}
                    <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-[#065F46] dark:bg-[#059669] text-white text-xs font-semibold shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] truncate">
                        {stop.customer_name}
                      </p>
                      <p className="text-xs text-[#52605B] dark:text-[#94A39E] truncate">
                        {stop.address}
                      </p>
                      <p className="text-xs text-[#52605B] dark:text-[#94A39E] mt-0.5">
                        {stop.weight_kg} {t('app.kg')} · {formatTime(stop.time_window_start)}–
                        {formatTime(stop.time_window_end)} · {t('routeDetail.popupEta')}:{' '}
                        {formatTime(stop.estimated_arrival)}
                      </p>
                    </div>
                  </div>

                  {isDraft ? (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveStop(idx, idx - 1)}
                        title={t('routeDetail.moveUp')}
                        className="p-1 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-white dark:hover:bg-[#0E1412] disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editableStops.length - 1}
                        onClick={() => moveStop(idx, idx + 1)}
                        title={t('routeDetail.moveDown')}
                        className="p-1 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-white dark:hover:bg-[#0E1412] disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editableStops.length <= 1}
                        onClick={() => removeStop(stop.order_id)}
                        title={t('routeDetail.removeStop')}
                        className="p-1 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10 disabled:opacity-40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        stop.status === 'failed'
                          ? 'text-[#DC2626] dark:text-[#EF4444]'
                          : 'text-[#52605B] dark:text-[#94A39E]'
                      }`}
                    >
                      {t(`routeDetail.stopStatuses.${stop.status}`, { defaultValue: stop.status })}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {isDraft && (
              <div className="p-4 border-t border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412]">
                <button
                  type="button"
                  disabled={!stopsDirty || busyAction === 'stops'}
                  onClick={handleSaveStops}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {busyAction === 'stops'
                    ? t('routeDetail.recalculating')
                    : t('routeDetail.saveStopsBtn')}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {vipDialogOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
            <h2 className="text-base font-semibold text-[#DC2626] dark:text-[#EF4444] mb-2">
              {t('routeDetail.vipDialogTitle')}
            </h2>
            <p className="text-sm text-[#0F1412] dark:text-[#F1F5F3] mb-5">{vipMessage}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVipDialogOpen(false)}
                className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={busyAction === 'approve'}
                onClick={() => handleApprove(true)}
                className="rounded-md bg-[#DC2626] dark:bg-[#EF4444] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] dark:hover:bg-[#DC2626] disabled:opacity-60"
              >
                {t('routeDetail.vipForceApprove')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteDialogOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3] mb-2">
              {t('routes.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#52605B] dark:text-[#94A39E] mb-5">
              {t('routes.deleteConfirmText', { id: route.id })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={busyAction === 'delete'}
                onClick={handleDeleteDraft}
                className="rounded-md bg-[#DC2626] dark:bg-[#EF4444] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] dark:hover:bg-[#DC2626] disabled:opacity-60"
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
