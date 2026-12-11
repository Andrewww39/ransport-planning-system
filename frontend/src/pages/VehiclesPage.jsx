import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import SortableTh from '../components/SortableTh';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney } from '../utils/format';
import {
  normalizeSpaces,
  validatePlateNumber,
  validateVehicleModel,
} from '../utils/validation';

const VEHICLE_STATUSES = ['available', 'in_transit', 'maintenance'];

const VEHICLE_STATUS_ORDER = {
  available: 0,
  in_transit: 1,
  maintenance: 2,
};

const EMPTY_FORM = {
  plate_number: '',
  model_name: '',
  max_weight_kg: '',
  max_volume_m3: '',
  fuel_consumption_l_100km: '',
  cost_per_km: '',
  status: 'available',
  is_external: false,
  driver_id: '',
};

export default function VehiclesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (typeFilter !== 'all') params.is_external = typeFilter === 'true';

      const [vehiclesRes, driverList] = await Promise.all([
        api.get('/vehicles/', { params }),
        fetchDrivers(user?.role),
      ]);
      setVehicles(Array.isArray(vehiclesRes.data) ? vehiclesRes.data : []);
      setDrivers(driverList);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, user?.role, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
      setSortDir(field === 'status' || field === 'id' ? 'asc' : 'desc');
    }
  };

  const sortedVehicles = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...vehicles].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'status') {
        cmp = (VEHICLE_STATUS_ORDER[a.status] ?? 99) - (VEHICLE_STATUS_ORDER[b.status] ?? 99);
      } else {
        cmp = Number(a[sortBy] ?? 0) - Number(b[sortBy] ?? 0);
      }
      if (cmp !== 0) return cmp * dir;
      return Number(a.id) - Number(b.id);
    });
  }, [vehicles, sortBy, sortDir]);

  const openCreateModal = () => {
    setEditingVehicle(null);
    setFormData(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (v) => {
    setEditingVehicle(v);
    setFormData({
      plate_number: v.plate_number || '',
      model_name: v.model_name || '',
      max_weight_kg: String(v.max_weight_kg ?? ''),
      max_volume_m3: String(v.max_volume_m3 ?? ''),
      fuel_consumption_l_100km: String(v.fuel_consumption_l_100km ?? ''),
      cost_per_km: String(v.cost_per_km ?? ''),
      status: v.status || 'available',
      is_external: Boolean(v.is_external),
      driver_id: v.driver_id ? String(v.driver_id) : '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setFormError('');

    const plateNumber = normalizeSpaces(formData.plate_number);
    const modelName = normalizeSpaces(formData.model_name);
    const plateErr = validatePlateNumber(plateNumber);
    if (plateErr) {
      setFormError(plateErr);
      return;
    }
    const modelErr = validateVehicleModel(modelName);
    if (modelErr) {
      setFormError(modelErr);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        plate_number: plateNumber,
        model_name: modelName,
        max_weight_kg: Number(formData.max_weight_kg),
        max_volume_m3: Number(formData.max_volume_m3),
        fuel_consumption_l_100km: Number(formData.fuel_consumption_l_100km),
        cost_per_km: Number(formData.cost_per_km),
        status: formData.status,
        is_external: Boolean(formData.is_external),
        driver_id: formData.driver_id ? Number(formData.driver_id) : null,
      };
      if (editingVehicle) {
        const res = await api.patch(`/vehicles/${editingVehicle.id}`, payload);
        setVehicles((prev) => prev.map((v) => (v.id === editingVehicle.id ? res.data : v)));
      } else {
        await api.post('/vehicles/', payload);
        await loadData();
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(extractApiError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    if (!importFile) return;
    setError('');
    setImporting(true);
    setImportResult(null);
    try {
      const body = new FormData();
      body.append('file', importFile);
      const res = await api.post('/vehicles/import', body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportResult(res.data);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    setDeleting(true);
    try {
      await api.delete(`/vehicles/${deleteTarget.id}`);
      setVehicles((prev) => prev.filter((v) => v.id !== deleteTarget.id));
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981]"
          >
            <Plus className="h-4 w-4" />
            {t('vehicles.addBtn')}
          </button>
          <button
            type="button"
            onClick={() => {
              setImportFile(null);
              setImportResult(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
          >
            <Upload className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            {t('vehicles.importBtn')}
          </button>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 text-[#52605B] dark:text-[#94A39E] ${loading ? 'animate-spin' : ''}`}
          />
          {t('app.refresh')}
        </button>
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

      <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-4 flex flex-wrap items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
        >
          <option value="all">{t('vehicles.allStatuses')}</option>
          {VEHICLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t(`vehicles.statuses.${st}`)}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
        >
          <option value="all">{t('vehicles.allTypes')}</option>
          <option value="false">{t('vehicles.ownType')}</option>
          <option value="true">{t('vehicles.externalType')}</option>
        </select>

        <div className="inline-flex items-center gap-1.5">
          <select
            value={sortBy}
            onChange={(e) => {
              const next = e.target.value;
              setSortBy(next);
              setSortDir(next === 'status' || next === 'id' ? 'asc' : 'desc');
            }}
            aria-label={t('app.sortBy')}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          >
            <option value="id">{t('vehicles.sortDefault')}</option>
            <option value="status">{t('vehicles.sortStatus')}</option>
            <option value="max_weight_kg">{t('vehicles.sortWeight')}</option>
            <option value="max_volume_m3">{t('vehicles.sortVolume')}</option>
            <option value="cost_per_km">{t('vehicles.sortCostPerKm')}</option>
          </select>
          <button
            type="button"
            onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            title={sortDir === 'asc' ? t('app.sortAsc') : t('app.sortDesc')}
            className="p-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] text-[#065F46] dark:text-[#10B981] hover:bg-[#ECFDF5] dark:hover:bg-[#1A2421]"
          >
            {sortDir === 'asc' ? (
              <ArrowUp className="h-4 w-4" />
            ) : (
              <ArrowDown className="h-4 w-4" />
            )}
          </button>
        </div>

        {(statusFilter !== 'all' || typeFilter !== 'all' || sortBy !== 'id' || sortDir !== 'asc') && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setTypeFilter('all');
              setSortBy('id');
              setSortDir('asc');
            }}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
          >
            {t('app.reset')}
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F4F7F6] dark:bg-[#0E1412] border-b border-[#D1D9D6] dark:border-[#23302C] text-[#52605B] dark:text-[#94A39E]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('vehicles.colPlate')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colModel')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colType')}</th>
                <SortableTh
                  label={t('vehicles.colCapacity')}
                  field="max_weight_kg"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('vehicles.colFuel')}</th>
                <SortableTh
                  label={t('vehicles.colCostPerKm')}
                  field="cost_per_km"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('vehicles.colDriver')}</th>
                <SortableTh
                  label={t('vehicles.colStatus')}
                  field="status"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D1D9D6] dark:divide-[#23302C]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : sortedVehicles.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                sortedVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                    <td className="px-4 py-3 font-medium text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {v.plate_number}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3]">{v.model_name}</td>
                    <td className="px-4 py-3 text-[#52605B] dark:text-[#94A39E] whitespace-nowrap">
                      {v.is_external ? t('vehicles.externalType') : t('vehicles.ownType')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {v.max_weight_kg} {t('app.kg')} / {v.max_volume_m3} {t('app.m3')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {v.fuel_consumption_l_100km} {t('app.l100km')}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {formatMoney(v.cost_per_km)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-[#52605B] dark:text-[#94A39E]">
                      {v.driver_id ? driverMap[v.driver_id] || `#${v.driver_id}` : t('vehicles.noDriver')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          v.status === 'available'
                            ? 'text-[#059669] dark:text-[#10B981]'
                            : v.status === 'maintenance'
                            ? 'text-[#DC2626] dark:text-[#EF4444]'
                            : 'text-[#0F1412] dark:text-[#F1F5F3]'
                        }`}
                      >
                        {t(`vehicles.statuses.${v.status}`, { defaultValue: v.status })}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          title={t('app.edit')}
                          className="p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(v)}
                          title={t('app.delete')}
                          className="p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#DC2626] dark:text-[#EF4444] hover:bg-[#FEF2F2] dark:hover:bg-[#EF4444]/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {editingVehicle ? t('vehicles.editTitle') : t('vehicles.createTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              {formError && (
                <div className="flex items-start gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-3 py-2.5 text-sm text-[#DC2626] dark:text-[#EF4444]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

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
                    value={formData.plate_number}
                    onChange={(e) => {
                      setFormError('');
                      setFormData((p) => ({ ...p, plate_number: e.target.value }));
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
                    placeholder="Mercedes-Benz Sprinter 316"
                    value={formData.model_name}
                    onChange={(e) => {
                      setFormError('');
                      setFormData((p) => ({ ...p, model_name: e.target.value }));
                    }}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('vehicles.maxWeightKg')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={formData.max_weight_kg}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, max_weight_kg: e.target.value }))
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
                    value={formData.max_volume_m3}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, max_volume_m3: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('vehicles.fuelConsumption')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={formData.fuel_consumption_l_100km}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, fuel_consumption_l_100km: e.target.value }))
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
                    value={formData.cost_per_km}
                    onChange={(e) => setFormData((p) => ({ ...p, cost_per_km: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('vehicles.status')}
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  >
                    {VEHICLE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {t(`vehicles.statuses.${st}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('vehicles.driver')}
                  </label>
                  <select
                    value={formData.driver_id}
                    onChange={(e) => setFormData((p) => ({ ...p, driver_id: e.target.value }))}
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
              </div>

              <label className="flex items-center gap-2 pt-1 text-sm text-[#0F1412] dark:text-[#F1F5F3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.is_external}
                  onChange={(e) => setFormData((p) => ({ ...p, is_external: e.target.checked }))}
                  className="h-4 w-4 rounded border-[#CBD5D0] dark:border-[#2A3833] accent-[#065F46] dark:accent-[#10B981] focus:ring-0"
                />
                <span>{t('vehicles.isExternal')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
                >
                  {saving ? t('app.saving') : t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {t('vehicles.importTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1.5">
                  {t('vehicles.importFileLabel')}
                </label>
                <input
                  type="file"
                  accept=".csv,.json"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="w-full text-sm text-[#0F1412] dark:text-[#F1F5F3] file:mr-3 file:rounded-md file:border file:border-[#CBD5D0] dark:file:border-[#2A3833] file:bg-[#F4F7F6] dark:file:bg-[#0E1412] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[#0F1412] dark:file:text-[#F1F5F3]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                >
                  {t('app.close')}
                </button>
                <button
                  type="submit"
                  disabled={!importFile || importing}
                  className="rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-50"
                >
                  {importing ? t('vehicles.importing') : t('vehicles.importSubmit')}
                </button>
              </div>
            </form>

            {importResult && (
              <div className="border-t border-[#D1D9D6] dark:border-[#23302C] pt-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                  <CheckCircle2 className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
                  <span>{t('vehicles.importSummary')}</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#ECFDF5] dark:bg-[#10B981]/10 p-3">
                    <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                      {t('vehicles.importedCount')}
                    </p>
                    <p className="text-lg font-semibold text-[#065F46] dark:text-[#10B981] mt-0.5">
                      {importResult.imported_count}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] p-3">
                    <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                      {t('vehicles.failedCount')}
                    </p>
                    <p
                      className={`text-lg font-semibold mt-0.5 ${
                        importResult.failed_count > 0
                          ? 'text-[#DC2626] dark:text-[#EF4444]'
                          : 'text-[#0F1412] dark:text-[#F1F5F3]'
                      }`}
                    >
                      {importResult.failed_count}
                    </p>
                  </div>
                </div>

                {importResult.errors?.length > 0 && (
                  <div className="rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 p-3 text-xs text-[#DC2626] dark:text-[#EF4444] space-y-1 max-h-40 overflow-y-auto">
                    <p className="font-semibold">{t('vehicles.validationErrors')}:</p>
                    {importResult.errors.map((msg, i) => (
                      <p key={i}>{msg}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6">
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3] mb-2">
              {t('vehicles.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#52605B] dark:text-[#94A39E] mb-5">
              {t('vehicles.deleteConfirmText', { plate: deleteTarget.plate_number })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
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
