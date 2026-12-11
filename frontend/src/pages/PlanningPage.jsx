import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney, todayIso } from '../utils/format';
import {
  normalizeSpaces,
  validatePlateNumber,
  validateVehicleModel,
} from '../utils/validation';

const EMPTY_EXT_VEHICLE = {
  plate_number: '',
  model_name: '',
  max_weight_kg: '',
  max_volume_m3: '',
  fuel_consumption_l_100km: '',
  cost_per_km: '',
};

async function fetchAllOrdersByStatus(status) {
  const first = await api.get('/orders/', {
    params: { status, page: 1, page_size: 100 },
  });
  const firstItems = Array.isArray(first.data?.items) ? first.data.items : [];
  const total = Number(first.data?.total || firstItems.length);
  if (total <= 100) return firstItems;

  const pages = Math.ceil(total / 100);
  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, i) =>
      api.get('/orders/', { params: { status, page: i + 2, page_size: 100 } })
    )
  );
  return [
    ...firstItems,
    ...rest.flatMap((r) => (Array.isArray(r.data?.items) ? r.data.items : [])),
  ];
}

export default function PlanningPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [plannedDate, setPlannedDate] = useState(todayIso);
  const [priority, setPriority] = useState('cost');

  const [newOrders, setNewOrders] = useState([]);
  const [availableVehicles, setAvailableVehicles] = useState([]);
  const [unallocatedOrders, setUnallocatedOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);

  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [selectedVehicleIds, setSelectedVehicleIds] = useState([]);
  const [selectedUnallocatedIds, setSelectedUnallocatedIds] = useState([]);

  const [planRoutes, setPlanRoutes] = useState([]);
  const [solverStatus, setSolverStatus] = useState('');
  const [hasRun, setHasRun] = useState(false);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const [externalModalOpen, setExternalModalOpen] = useState(false);
  const [externalOrderIds, setExternalOrderIds] = useState([]);
  const [externalMode, setExternalMode] = useState('existing');
  const [externalVehicleId, setExternalVehicleId] = useState('');
  const [externalDriverId, setExternalDriverId] = useState('');
  const [newExternalVehicle, setNewExternalVehicle] = useState(EMPTY_EXT_VEHICLE);
  const [externalFormError, setExternalFormError] = useState('');
  const [assigningExternal, setAssigningExternal] = useState(false);

  const loadInputs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [newList, unallocList, vehRes, driverList] = await Promise.all([
        fetchAllOrdersByStatus('new'),
        fetchAllOrdersByStatus('unallocated'),
        api.get('/vehicles/', { params: { status: 'available' } }),
        fetchDrivers(user?.role),
      ]);
      const vehiclesList = Array.isArray(vehRes.data) ? vehRes.data : [];

      setNewOrders(newList);
      setUnallocatedOrders(unallocList);
      setAvailableVehicles(vehiclesList);
      setDrivers(driverList);

      setSelectedOrderIds(newList.filter((o) => !o.needs_geocoding).map((o) => o.id));
      setSelectedVehicleIds(vehiclesList.map((v) => v.id));
      setSelectedUnallocatedIds([]);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [user?.role, t]);

  useEffect(() => {
    loadInputs();
  }, [loadInputs]);

  const eligibleNewOrders = useMemo(
    () => newOrders.filter((o) => !o.needs_geocoding),
    [newOrders]
  );

  const availableExternalVehicles = useMemo(
    () => availableVehicles.filter((v) => v.is_external),
    [availableVehicles]
  );

  const externalTargetOrders = useMemo(() => {
    const idSet = new Set(externalOrderIds);
    return unallocatedOrders.filter((o) => idSet.has(o.id));
  }, [unallocatedOrders, externalOrderIds]);

  const toggleOrder = (id) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleVehicle = (id) => {
    setSelectedVehicleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleUnallocated = (id) => {
    setSelectedUnallocatedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunPlanning = async () => {
    if (selectedOrderIds.length === 0 || selectedVehicleIds.length === 0) {
      setError(t('planning.selectValidWarning'));
      return;
    }
    setError('');
    setRunning(true);
    try {
      const res = await api.post('/routing/plan', {
        order_ids: selectedOrderIds,
        vehicle_ids: selectedVehicleIds,
        priority,
        planned_date: plannedDate,
      });
      setPlanRoutes(Array.isArray(res.data?.routes) ? res.data.routes : []);
      setSolverStatus(res.data?.solver_status || '');
      setHasRun(true);
      await loadInputs();
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setRunning(false);
    }
  };

  const handleMoveToWaitPool = async (orderIds) => {
    if (!orderIds.length) return;
    setError('');
    try {
      await Promise.all(
        orderIds.map((id) => api.post(`/routing/unallocated/${id}/wait`))
      );
      await loadInputs();
    } catch (err) {
      setError(extractApiError(err, t));
    }
  };

  const openExternalModal = (orderIds) => {
    if (!orderIds.length) return;
    setExternalOrderIds(orderIds);
    const hasExisting = availableExternalVehicles.length > 0;
    setExternalMode(hasExisting ? 'existing' : 'new');
    setExternalVehicleId(hasExisting ? String(availableExternalVehicles[0].id) : '');
    setExternalDriverId('');
    setNewExternalVehicle(EMPTY_EXT_VEHICLE);
    setExternalFormError('');
    setExternalModalOpen(true);
  };

  const handleAssignExternal = async (e) => {
    e.preventDefault();
    setError('');
    setExternalFormError('');

    if (externalMode === 'new') {
      const plateNumber = normalizeSpaces(newExternalVehicle.plate_number);
      const modelName = normalizeSpaces(newExternalVehicle.model_name);
      const plateErr = validatePlateNumber(plateNumber);
      if (plateErr) {
        setExternalFormError(plateErr);
        return;
      }
      const modelErr = validateVehicleModel(modelName);
      if (modelErr) {
        setExternalFormError(modelErr);
        return;
      }
    }

    setAssigningExternal(true);
    try {
      const payload = {
        order_ids: externalOrderIds,
        planned_date: plannedDate,
        driver_id: externalDriverId ? Number(externalDriverId) : null,
      };
      if (externalMode === 'existing') {
        payload.vehicle_id = Number(externalVehicleId);
      } else {
        payload.vehicle = {
          plate_number: normalizeSpaces(newExternalVehicle.plate_number),
          model_name: normalizeSpaces(newExternalVehicle.model_name),
          max_weight_kg: Number(newExternalVehicle.max_weight_kg),
          max_volume_m3: Number(newExternalVehicle.max_volume_m3),
          fuel_consumption_l_100km: Number(newExternalVehicle.fuel_consumption_l_100km),
          cost_per_km: Number(newExternalVehicle.cost_per_km),
        };
      }
      const res = await api.post('/routing/unallocated/assign-external', payload);
      setPlanRoutes((prev) => [res.data, ...prev]);
      setHasRun(true);
      setExternalModalOpen(false);
      await loadInputs();
    } catch (err) {
      setExternalFormError(extractApiError(err, t));
    } finally {
      setAssigningExternal(false);
    }
  };

  const extWeight = externalTargetOrders.reduce((s, o) => s + Number(o.weight_kg || 0), 0);
  const extVolume = externalTargetOrders.reduce((s, o) => s + Number(o.volume_m3 || 0), 0);
  const extRevenue = externalTargetOrders.reduce((s, o) => s + Number(o.revenue || 0), 0);

  return (
    <div className="space-y-6">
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

      <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
              {t('planning.plannedDate')}
            </label>
            <input
              type="date"
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
              className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
              {t('planning.priority')}
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
            >
              <option value="cost">{t('planning.priorities.cost')}</option>
              <option value="distance">{t('planning.priorities.distance')}</option>
              <option value="time">{t('planning.priorities.time')}</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadInputs}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#52605B] dark:text-[#94A39E] ${loading ? 'animate-spin' : ''}`}
            />
            {t('app.refresh')}
          </button>
          <button
            type="button"
            onClick={handleRunPlanning}
            disabled={running || loading}
            className="inline-flex items-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {running ? t('planning.running') : t('planning.runBtn')}
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('planning.newOrdersTitle')} ({selectedOrderIds.length}/{eligibleNewOrders.length})
            </h2>
            {eligibleNewOrders.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedOrderIds(
                    selectedOrderIds.length === eligibleNewOrders.length
                      ? []
                      : eligibleNewOrders.map((o) => o.id)
                  )
                }
                className="text-xs font-medium text-[#065F46] dark:text-[#10B981] hover:underline"
              >
                {selectedOrderIds.length === eligibleNewOrders.length
                  ? t('app.clear')
                  : t('app.selectAll')}
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
            {loading ? (
              <div className="px-4 py-6 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
                {t('app.loading')}
              </div>
            ) : newOrders.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
                {t('planning.noNewOrders')}
              </div>
            ) : (
              newOrders.map((o) => {
                const disabled = o.needs_geocoding;
                return (
                  <label
                    key={o.id}
                    className={`px-4 py-2.5 flex items-start gap-3 text-sm ${
                      disabled
                        ? 'bg-[#FEF2F2]/50 dark:bg-[#EF4444]/10'
                        : 'hover:bg-[#F4F7F6] dark:hover:bg-[#192320] cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={selectedOrderIds.includes(o.id)}
                      onChange={() => toggleOrder(o.id)}
                      className="mt-0.5 h-4 w-4 rounded border-[#CBD5D0] dark:border-[#2A3833] accent-[#065F46] dark:accent-[#10B981] focus:ring-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#0F1412] dark:text-[#F1F5F3] truncate">
                          {o.customer_name}
                        </span>
                        <span className="text-xs text-[#52605B] dark:text-[#94A39E] shrink-0">
                          {o.weight_kg} {t('app.kg')} · {formatMoney(o.revenue)} {t('app.currency')}
                        </span>
                      </div>
                      <p className="text-xs text-[#52605B] dark:text-[#94A39E] truncate">
                        {o.address}
                      </p>
                      {disabled && (
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#DC2626] dark:text-[#EF4444]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {t('planning.missingCoordsNote')}
                          </span>
                          <Link to="/orders" className="underline">
                            {t('planning.goToOrders')}
                          </Link>
                        </div>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('planning.availableVehiclesTitle')} ({selectedVehicleIds.length}/
              {availableVehicles.length})
            </h2>
            {availableVehicles.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedVehicleIds(
                    selectedVehicleIds.length === availableVehicles.length
                      ? []
                      : availableVehicles.map((v) => v.id)
                  )
                }
                className="text-xs font-medium text-[#065F46] dark:text-[#10B981] hover:underline"
              >
                {selectedVehicleIds.length === availableVehicles.length
                  ? t('app.clear')
                  : t('app.selectAll')}
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
            {loading ? (
              <div className="px-4 py-6 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
                {t('app.loading')}
              </div>
            ) : availableVehicles.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-[#52605B] dark:text-[#94A39E]">
                {t('planning.noAvailableVehicles')}
              </div>
            ) : (
              availableVehicles.map((v) => (
                <label
                  key={v.id}
                  htmlFor={`planning-vehicle-${v.id}`}
                  aria-label={`${v.plate_number} - ${v.model_name}`}
                  className="px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#F4F7F6] dark:hover:bg-[#192320] cursor-pointer"
                >
                  <input
                    id={`planning-vehicle-${v.id}`}
                    type="checkbox"
                    checked={selectedVehicleIds.includes(v.id)}
                    onChange={() => toggleVehicle(v.id)}
                    className="h-4 w-4 rounded border-[#CBD5D0] dark:border-[#2A3833] accent-[#065F46] dark:accent-[#10B981] focus:ring-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                        {v.plate_number} - {v.model_name}
                      </span>
                      <span className="text-xs text-[#52605B] dark:text-[#94A39E] shrink-0">
                        {v.is_external ? t('vehicles.externalType') : t('vehicles.ownType')}
                      </span>
                    </div>
                    <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                      {v.max_weight_kg} {t('app.kg')} · {v.max_volume_m3} {t('app.m3')} ·{' '}
                      {formatMoney(v.cost_per_km)} {t('app.currency')}/{t('app.km')}
                    </p>
                  </div>
                </label>
              ))
            )}
          </div>
        </div>
      </section>

      {hasRun && (
        <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('planning.resultsTitle')}
            </h2>
            {solverStatus && (
              <span className="text-xs text-[#52605B] dark:text-[#94A39E]">
                {t('planning.solverStatus')}: {solverStatus}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F7F6] dark:bg-[#0E1412] border-b border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('routes.colId')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colVehicle')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colStops')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colDistance')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colCost')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colRevenue')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.colMargin')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
                {planRoutes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[#52605B] dark:text-[#94A39E]">
                      {t('planning.noRoutesCreated')}
                    </td>
                  </tr>
                ) : (
                  planRoutes.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                      <td className="px-4 py-3 font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                        #{r.id}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                          {r.plate_number}
                        </span>
                        <span className="text-xs text-[#52605B] dark:text-[#94A39E] ml-2">
                          {r.model_name}
                          {r.is_external ? ` (${t('dashboard.externalTag')})` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">
                        {r.stops_count}
                      </td>
                      <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">
                        {Number(r.total_distance_km).toFixed(1)} {t('app.km')}
                      </td>
                      <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">
                        {formatMoney(r.estimated_cost)} {t('app.currency')}
                      </td>
                      <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">
                        {formatMoney(r.estimated_revenue)} {t('app.currency')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            r.is_profitable
                              ? 'text-[#059669] dark:text-[#10B981]'
                              : 'text-[#DC2626] dark:text-[#EF4444]'
                          }`}
                        >
                          {Number(r.profit_margin_pct).toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/routes/${r.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-1.5 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t('app.open')}
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {unallocatedOrders.length > 0 && (
        <section className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D1D9D6] dark:border-[#23302C] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('planning.unallocatedTitle')} ({unallocatedOrders.length})
            </h2>

            {selectedUnallocatedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMoveToWaitPool(selectedUnallocatedIds)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-1.5 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                >
                  <Clock className="h-3.5 w-3.5 text-[#52605B] dark:text-[#94A39E]" />
                  {t('planning.waitPoolSelected')} ({selectedUnallocatedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => openExternalModal(selectedUnallocatedIds)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#065F46] dark:bg-[#059669] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981]"
                >
                  <Truck className="h-3.5 w-3.5" />
                  {t('planning.assignExternalSelected')} ({selectedUnallocatedIds.length})
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F7F6] dark:bg-[#0E1412] border-b border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
                <tr>
                  <th className="px-4 py-3 w-10">
                    <input
                      type="checkbox"
                      checked={
                        unallocatedOrders.length > 0 &&
                        selectedUnallocatedIds.length === unallocatedOrders.length
                      }
                      onChange={() =>
                        setSelectedUnallocatedIds(
                          selectedUnallocatedIds.length === unallocatedOrders.length
                            ? []
                            : unallocatedOrders.map((o) => o.id)
                        )
                      }
                      className="h-4 w-4 rounded border-[#CBD5D0] dark:border-[#2A3833] accent-[#065F46] dark:accent-[#10B981] focus:ring-0"
                    />
                  </th>
                  <th className="px-4 py-3 font-medium">{t('orders.colCustomer')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.colAddress')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.colCargo')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.colRevenue')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
                {unallocatedOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedUnallocatedIds.includes(o.id)}
                        onChange={() => toggleUnallocated(o.id)}
                        className="h-4 w-4 rounded border-[#CBD5D0] dark:border-[#2A3833] accent-[#065F46] dark:accent-[#10B981] focus:ring-0"
                      />
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                      {o.customer_name}
                    </td>
                    <td className="px-4 py-3 text-[#52605B] dark:text-[#94A39E]">{o.address}</td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {o.weight_kg} {t('app.kg')} · {o.volume_m3} {t('app.m3')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {formatMoney(o.revenue)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleMoveToWaitPool([o.id])}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-2.5 py-1 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                        >
                          <Clock className="h-3.5 w-3.5 text-[#52605B] dark:text-[#94A39E]" />
                          {t('planning.toWaitPool')}
                        </button>
                        <button
                          type="button"
                          onClick={() => openExternalModal([o.id])}
                          className="inline-flex items-center gap-1 rounded bg-[#065F46] dark:bg-[#059669] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981]"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          {t('planning.assignExternal')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {externalModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {t('planning.externalModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setExternalModalOpen(false)}
                className="p-1 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#52605B] dark:text-[#94A39E] mb-4">
              {t('planning.selectedOrdersSummary', {
                count: externalTargetOrders.length,
                weight: extWeight.toFixed(1),
                volume: extVolume.toFixed(1),
                revenue: formatMoney(extRevenue),
              })}
            </p>

            <div className="flex rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] p-1 mb-4">
              <button
                type="button"
                onClick={() => setExternalMode('existing')}
                className={`flex-1 rounded py-1.5 text-xs font-medium ${
                  externalMode === 'existing'
                    ? 'bg-white dark:bg-[#131A18] text-[#0F1412] dark:text-[#F1F5F3] border border-[#D1D9D6] dark:border-[#23302C]'
                    : 'text-[#52605B] dark:text-[#94A39E]'
                }`}
              >
                {t('planning.useExistingExternal')}
              </button>
              <button
                type="button"
                onClick={() => setExternalMode('new')}
                className={`flex-1 rounded py-1.5 text-xs font-medium ${
                  externalMode === 'new'
                    ? 'bg-white dark:bg-[#131A18] text-[#0F1412] dark:text-[#F1F5F3] border border-[#D1D9D6] dark:border-[#23302C]'
                    : 'text-[#52605B] dark:text-[#94A39E]'
                }`}
              >
                {t('planning.createNewExternal')}
              </button>
            </div>

            <form onSubmit={handleAssignExternal} className="space-y-3.5">
              {externalFormError && (
                <div className="flex items-start gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-3 py-2.5 text-sm text-[#DC2626] dark:text-[#EF4444]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{externalFormError}</span>
                </div>
              )}

              {externalMode === 'existing' ? (
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('planning.selectExternalVehicle')}
                  </label>
                  {availableExternalVehicles.length === 0 ? (
                    <p className="text-sm text-[#52605B] dark:text-[#94A39E]">
                      {t('planning.noExternalVehicles')}
                    </p>
                  ) : (
                    <select
                      required
                      value={externalVehicleId}
                      onChange={(e) => setExternalVehicleId(e.target.value)}
                      className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                    >
                      {availableExternalVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate_number} — {v.model_name} ({v.max_weight_kg} {t('app.kg')})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.plateNumber')}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={4}
                        maxLength={32}
                        placeholder="АА 1234 ВВ"
                        value={newExternalVehicle.plate_number}
                        onChange={(e) => {
                          setExternalFormError('');
                          setNewExternalVehicle((p) => ({ ...p, plate_number: e.target.value }));
                        }}
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.modelName')}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={100}
                        placeholder="Volvo FL 250"
                        value={newExternalVehicle.model_name}
                        onChange={(e) => {
                          setExternalFormError('');
                          setNewExternalVehicle((p) => ({ ...p, model_name: e.target.value }));
                        }}
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.maxWeightKg')}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        required
                        value={newExternalVehicle.max_weight_kg}
                        onChange={(e) =>
                          setNewExternalVehicle((p) => ({ ...p, max_weight_kg: e.target.value }))
                        }
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.maxVolumeM3')}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        required
                        value={newExternalVehicle.max_volume_m3}
                        onChange={(e) =>
                          setNewExternalVehicle((p) => ({ ...p, max_volume_m3: e.target.value }))
                        }
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.fuelConsumption')}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        required
                        value={newExternalVehicle.fuel_consumption_l_100km}
                        onChange={(e) =>
                          setNewExternalVehicle((p) => ({
                            ...p,
                            fuel_consumption_l_100km: e.target.value,
                          }))
                        }
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                        {t('vehicles.costPerKm')}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newExternalVehicle.cost_per_km}
                        onChange={(e) =>
                          setNewExternalVehicle((p) => ({ ...p, cost_per_km: e.target.value }))
                        }
                        className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                  {t('planning.optionalDriver')}
                </label>
                <select
                  value={externalDriverId}
                  onChange={(e) => setExternalDriverId(e.target.value)}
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExternalModalOpen(false)}
                  className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    assigningExternal ||
                    (externalMode === 'existing' && !externalVehicleId)
                  }
                  className="rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-50"
                >
                  {assigningExternal ? t('app.saving') : t('planning.createExternalRoute')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
