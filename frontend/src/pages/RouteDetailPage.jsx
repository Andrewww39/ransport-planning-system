import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Loader2,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import RouteMap from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney, formatTime } from '../utils/format';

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
      <div className="py-12 text-center text-sm text-[#64748B]">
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
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E293B] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('routeDetail.backToRoutes')}
        </Link>
        {error && (
          <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  }

  const isDraft = route.status === 'draft';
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
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-4 w-4 text-[#64748B]" />
            {t('app.back')}
          </Link>
          <h2 className="text-lg font-semibold text-[#0F172A]">
            {t('routeDetail.routeHeader', { id: route.id })}
          </h2>
          <span className="text-sm text-[#64748B]">
            {route.planned_date} · {t(`dashboard.routeStatuses.${route.status}`)} ·{' '}
            {Number(route.total_distance_km).toFixed(1)} {t('app.km')} ·{' '}
            {route.estimated_duration_min} {t('app.min')}
          </span>
        </div>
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

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-white px-4 py-3 text-sm text-[#0F172A]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#1E293B]" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice('')} className="p-0.5 text-[#64748B]">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-3">
          <RouteMap depot={depot} stops={editableStops} geometry={route.geometry} />
        </div>

        <div className="xl:col-span-5 space-y-4">
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#0F172A]">
              {t('routeDetail.financialsTitle')}
            </h3>

            {!route.is_profitable && (
              <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t('routeDetail.lowMarginWarning')}</span>
              </div>
            )}

            <dl className="space-y-2 text-sm">
              <div className="flex justify-between text-[#64748B]">
                <dt>{t('routeDetail.fuelCost')}</dt>
                <dd className="text-[#0F172A]">
                  {formatMoney(fin?.fuel_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <dt>{t('routeDetail.amortizationCost')}</dt>
                <dd className="text-[#0F172A]">
                  {formatMoney(fin?.amortization_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <dt>{t('routeDetail.driverCost')}</dt>
                <dd className="text-[#0F172A]">
                  {formatMoney(fin?.driver_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E2E8F0] font-medium text-[#0F172A]">
                <dt>{t('routeDetail.totalCost')}</dt>
                <dd>
                  {formatMoney(fin?.estimated_cost)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between text-[#0F172A]">
                <dt>{t('routeDetail.revenue')}</dt>
                <dd>
                  {formatMoney(fin?.estimated_revenue)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt className="text-[#0F172A]">{t('routeDetail.netProfit')}</dt>
                <dd
                  className={
                    Number(fin?.estimated_profit || 0) < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                  }
                >
                  {formatMoney(fin?.estimated_profit)} {t('app.currency')}
                </dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt className="text-[#0F172A]">{t('routeDetail.margin')}</dt>
                <dd className={route.is_profitable ? 'text-[#0F172A]' : 'text-[#DC2626]'}>
                  {Number(route.profit_margin_pct).toFixed(1)}%
                </dd>
              </div>
            </dl>
          </section>

          {isDraft && (
            <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3.5">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {t('routeDetail.draftControlsTitle')}
              </h3>

              <div>
                <label className="block text-sm font-medium text-[#0F172A] mb-1">
                  {t('routeDetail.vehicleLabel')}
                </label>
                <select
                  value={route.vehicle_id}
                  disabled={busyAction === 'vehicle'}
                  onChange={(e) => handleVehicleChange(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none disabled:opacity-60"
                >
                  {selectableVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate_number} — {v.model_name} ({v.max_weight_kg} {t('app.kg')})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0F172A] mb-1">
                  {t('routeDetail.driverLabel')}
                </label>
                <select
                  value={selectedDriverId}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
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
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-60"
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
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-white px-3 py-2 text-sm font-medium text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  {t('routeDetail.deleteDraftBtn')}
                </button>
              </div>
            </section>
          )}

          <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {t('routeDetail.stopsTitle')} ({editableStops.length})
              </h3>
              <span className="text-xs text-[#64748B]">
                {t('routeDetail.capacityLabel')}: {totalWeight.toFixed(0)}
                {currentVehicle ? `/${currentVehicle.max_weight_kg}` : ''} {t('app.kg')} ·{' '}
                {totalVolume.toFixed(1)}
                {currentVehicle ? `/${currentVehicle.max_volume_m3}` : ''} {t('app.m3')}
              </span>
            </div>

            <div className="divide-y divide-[#E2E8F0]">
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
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-[#F8FAFC]"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isDraft && (
                      <GripVertical className="h-4 w-4 text-[#64748B] mt-0.5 shrink-0 cursor-grab" />
                    )}
                    <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-[#1E293B] text-white text-xs font-semibold shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0F172A] truncate">
                        {stop.customer_name}
                      </p>
                      <p className="text-xs text-[#64748B] truncate">{stop.address}</p>
                      <p className="text-xs text-[#64748B] mt-0.5">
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
                        className="p-1 rounded border border-[#E2E8F0] text-[#0F172A] hover:bg-white disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editableStops.length - 1}
                        onClick={() => moveStop(idx, idx + 1)}
                        title={t('routeDetail.moveDown')}
                        className="p-1 rounded border border-[#E2E8F0] text-[#0F172A] hover:bg-white disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editableStops.length <= 1}
                        onClick={() => removeStop(stop.order_id)}
                        title={t('routeDetail.removeStop')}
                        className="p-1 rounded border border-[#E2E8F0] text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        stop.status === 'failed' ? 'text-[#DC2626]' : 'text-[#64748B]'
                      }`}
                    >
                      {t(`routeDetail.stopStatuses.${stop.status}`, { defaultValue: stop.status })}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {isDraft && (
              <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC]">
                <button
                  type="button"
                  disabled={!stopsDirty || busyAction === 'stops'}
                  onClick={handleSaveStops}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h2 className="text-base font-semibold text-[#DC2626] mb-2">
              {t('routeDetail.vipDialogTitle')}
            </h2>
            <p className="text-sm text-[#0F172A] mb-5">{vipMessage}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVipDialogOpen(false)}
                className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={busyAction === 'approve'}
                onClick={() => handleApprove(true)}
                className="rounded-md bg-[#DC2626] px-4 py-2 text-sm font-medium text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {t('routeDetail.vipForceApprove')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteDialogOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h2 className="text-base font-semibold text-[#0F172A] mb-2">
              {t('routes.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#64748B] mb-5">
              {t('routes.deleteConfirmText', { id: route.id })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={busyAction === 'delete'}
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
