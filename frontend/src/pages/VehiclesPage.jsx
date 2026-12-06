import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { fetchDrivers, formatMoney } from '../utils/format';

const VEHICLE_STATUSES = ['available', 'in_transit', 'maintenance'];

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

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

  const openCreateModal = () => {
    setEditingVehicle(null);
    setFormData(EMPTY_FORM);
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
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        plate_number: formData.plate_number.trim(),
        model_name: formData.model_name.trim(),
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
      setError(extractApiError(err, t));
    } finally {
      setSaving(false);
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
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A]"
        >
          <Plus className="h-4 w-4" />
          {t('vehicles.addBtn')}
        </button>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#64748B] ${loading ? 'animate-spin' : ''}`} />
          {t('app.refresh')}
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

      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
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
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
        >
          <option value="all">{t('vehicles.allTypes')}</option>
          <option value="false">{t('vehicles.ownType')}</option>
          <option value="true">{t('vehicles.externalType')}</option>
        </select>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-medium">{t('vehicles.colPlate')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colModel')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colType')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colCapacity')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colFuel')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colCostPerKm')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colDriver')}</th>
                <th className="px-4 py-3 font-medium">{t('vehicles.colStatus')}</th>
                <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : vehicles.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#64748B]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                      {v.plate_number}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">{v.model_name}</td>
                    <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                      {v.is_external ? t('vehicles.externalType') : t('vehicles.ownType')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {v.max_weight_kg} {t('app.kg')} / {v.max_volume_m3} {t('app.m3')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {v.fuel_consumption_l_100km} {t('app.l100km')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {formatMoney(v.cost_per_km)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {v.driver_id ? driverMap[v.driver_id] || `#${v.driver_id}` : t('vehicles.noDriver')}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A] whitespace-nowrap">
                      {t(`vehicles.statuses.${v.status}`, { defaultValue: v.status })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          title={t('app.edit')}
                          className="p-1.5 rounded border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(v)}
                          title={t('app.delete')}
                          className="p-1.5 rounded border border-[#E2E8F0] text-[#DC2626] hover:bg-[#FEF2F2]"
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
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#0F172A]">
                {editingVehicle ? t('vehicles.editTitle') : t('vehicles.createTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
                    {t('vehicles.plateNumber')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={formData.plate_number}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, plate_number: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
                    {t('vehicles.modelName')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={formData.model_name}
                    onChange={(e) => setFormData((p) => ({ ...p, model_name: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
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
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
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
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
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
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
                    {t('vehicles.costPerKm')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.cost_per_km}
                    onChange={(e) => setFormData((p) => ({ ...p, cost_per_km: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
                    {t('vehicles.status')}
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E293B] focus:outline-none"
                  >
                    {VEHICLE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {t(`vehicles.statuses.${st}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F172A] mb-1">
                    {t('vehicles.driver')}
                  </label>
                  <select
                    value={formData.driver_id}
                    onChange={(e) => setFormData((p) => ({ ...p, driver_id: e.target.value }))}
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
              </div>

              <label className="flex items-center gap-2 pt-1 text-sm text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.is_external}
                  onChange={(e) => setFormData((p) => ({ ...p, is_external: e.target.checked }))}
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#1E293B] focus:ring-0"
                />
                <span>{t('vehicles.isExternal')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#1E293B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F172A] disabled:opacity-60"
                >
                  {saving ? t('app.saving') : t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h2 className="text-base font-semibold text-[#0F172A] mb-2">
              {t('vehicles.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#64748B] mb-5">
              {t('vehicles.deleteConfirmText', { plate: deleteTarget.plate_number })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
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
