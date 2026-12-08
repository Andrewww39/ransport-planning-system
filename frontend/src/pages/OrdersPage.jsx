import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import api, { extractApiError } from '../api/client';
import OrderLocationModal from '../components/OrderLocationModal';
import SortableTh from '../components/SortableTh';
import { formatMoney, formatTime } from '../utils/format';

const ORDER_STATUSES = [
  'new',
  'assigned',
  'unallocated',
  'waiting_pool',
  'in_transit',
  'delivered',
  'archived',
];

const EMPTY_FORM = {
  external_id: '',
  customer_name: '',
  address: '',
  weight_kg: '',
  volume_m3: '',
  cargo_category: '',
  time_window_start: '08:00',
  time_window_end: '18:00',
  revenue: '',
  priority: '1',
};

export default function OrdersPage() {
  const { t } = useTranslation();
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('desc');
  const [categories, setCategories] = useState([]);
  const [depotCenter, setDepotCenter] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [geocodingOrders, setGeocodingOrders] = useState([]);

  const [locationTarget, setLocationTarget] = useState(null);

  const loadMeta = useCallback(async () => {
    try {
      const [settingsRes, compatRes] = await Promise.all([
        api.get('/analytics/settings'),
        api.get('/orders/compatibility'),
      ]);
      const s = settingsRes.data;
      if (s?.depot_lat != null && s?.depot_lon != null) {
        setDepotCenter([s.depot_lat, s.depot_lon]);
      }
      const catSet = new Set();
      (Array.isArray(compatRes.data) ? compatRes.data : []).forEach((r) => {
        if (r.category_a) catSet.add(r.category_a);
        if (r.category_b) catSet.add(r.category_b);
      });
      setCategories(Array.from(catSet));
    } catch {
      // ignore metadata failure
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: pageSize, sort_by: sortBy, sort_dir: sortDir };
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (categoryFilter !== 'all') params.cargo_category = categoryFilter;

      const res = await api.get('/orders/', { params });
      const data = res.data;
      setOrders(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total || 0));
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortDir, search, statusFilter, categoryFilter, t]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const categoryOptions = useMemo(() => {
    const set = new Set(categories);
    orders.forEach((o) => {
      if (o.cargo_category) set.add(o.cargo_category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'uk'));
  }, [categories, orders]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const fromItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toItem = Math.min(total, page * pageSize);

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'status' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingOrder(null);
    setFormData(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (order) => {
    setEditingOrder(order);
    setFormData({
      external_id: order.external_id || '',
      customer_name: order.customer_name || '',
      address: order.address || '',
      weight_kg: String(order.weight_kg ?? ''),
      volume_m3: String(order.volume_m3 ?? ''),
      cargo_category: order.cargo_category || '',
      time_window_start: formatTime(order.time_window_start),
      time_window_end: formatTime(order.time_window_end),
      revenue: String(order.revenue ?? ''),
      priority: String(order.priority ?? '1'),
    });
    setFormOpen(true);
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    setError('');
    setSavingForm(true);
    try {
      const payload = {
        external_id: formData.external_id.trim() || null,
        customer_name: formData.customer_name.trim(),
        address: formData.address.trim(),
        weight_kg: Number(formData.weight_kg),
        volume_m3: Number(formData.volume_m3),
        cargo_category: formData.cargo_category.trim(),
        time_window_start: formData.time_window_start,
        time_window_end: formData.time_window_end,
        revenue: Number(formData.revenue),
        priority: Number(formData.priority),
      };
      if (editingOrder) {
        const res = await api.patch(`/orders/${editingOrder.id}`, payload);
        setOrders((prev) => prev.map((o) => (o.id === editingOrder.id ? res.data : o)));
      } else {
        await api.post('/orders/', payload);
        setPage(1);
        await loadOrders();
      }
      setFormOpen(false);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSavingForm(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    setDeleting(true);
    try {
      await api.delete(`/orders/${deleteTarget.id}`);
      setDeleteTarget(null);
      await loadOrders();
    } catch (err) {
      setError(extractApiError(err, t));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    if (!importFile) return;
    setError('');
    setImporting(true);
    setImportResult(null);
    setGeocodingOrders([]);
    try {
      const body = new FormData();
      body.append('file', importFile);
      const res = await api.post('/orders/import', body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const result = res.data;
      setImportResult(result);

      if (Array.isArray(result?.needs_geocoding_ids) && result.needs_geocoding_ids.length > 0) {
        const fetched = await Promise.all(
          result.needs_geocoding_ids.map((id) =>
            api
              .get(`/orders/${id}`)
              .then((r) => r.data)
              .catch(() => ({ id, customer_name: `#${id}`, address: '' }))
          )
        );
        setGeocodingOrders(fetched);
      }

      setPage(1);
      await loadOrders();
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setImporting(false);
    }
  };

  const handleLocationSaved = (updated) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    setGeocodingOrders((prev) => prev.filter((o) => o.id !== updated.id));
    setLocationTarget(null);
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
            {t('orders.createBtn')}
          </button>
          <button
            type="button"
            onClick={() => {
              setImportFile(null);
              setImportResult(null);
              setGeocodingOrders([]);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] shadow-sm hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
          >
            <Upload className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            {t('orders.importBtn')}
          </button>
        </div>

        <button
          type="button"
          onClick={loadOrders}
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

      <div className="bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[#52605B] dark:text-[#94A39E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('orders.searchPlaceholder')}
            className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] pl-9 pr-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
        >
          <option value="all">{t('orders.allStatuses')}</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t(`orders.statuses.${st}`)}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
        >
          <option value="all">{t('orders.allCategories')}</option>
          {categoryOptions.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <div className="inline-flex items-center gap-1.5">
          <select
            value={sortBy}
            onChange={(e) => {
              const next = e.target.value;
              setSortBy(next);
              setSortDir(next === 'status' ? 'asc' : 'desc');
              setPage(1);
            }}
            aria-label={t('app.sortBy')}
            className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
          >
            <option value="id">{t('orders.sortDefault')}</option>
            <option value="status">{t('orders.sortStatus')}</option>
            <option value="revenue">{t('orders.sortRevenue')}</option>
            <option value="weight_kg">{t('orders.sortWeight')}</option>
            <option value="volume_m3">{t('orders.sortVolume')}</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
              setPage(1);
            }}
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

        {(search ||
          statusFilter !== 'all' ||
          categoryFilter !== 'all' ||
          sortBy !== 'id' ||
          sortDir !== 'desc') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setCategoryFilter('all');
              setSortBy('id');
              setSortDir('desc');
              setPage(1);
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
                <th className="px-4 py-3 font-medium">{t('orders.colCustomer')}</th>
                <th className="px-4 py-3 font-medium">{t('orders.colAddress')}</th>
                <SortableTh
                  label={t('orders.colCargo')}
                  field="weight_kg"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('orders.colWindow')}</th>
                <SortableTh
                  label={t('orders.colRevenue')}
                  field="revenue"
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 font-medium">{t('orders.colCoords')}</th>
                <SortableTh
                  label={t('orders.colStatus')}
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
                  <td colSpan={8} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    {t('app.loading')}
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#52605B] dark:text-[#94A39E]">
                    {t('app.noData')}
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#F4F7F6] dark:hover:bg-[#192320]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0F1412] dark:text-[#F1F5F3]">
                        {order.customer_name}
                      </p>
                      <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                        {order.external_id ? `${order.external_id} · ` : ''}
                        {t('orders.colPriority')}: {order.priority}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] max-w-[240px]">
                      {order.address}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[#0F1412] dark:text-[#F1F5F3]">
                        {order.weight_kg} {t('app.kg')} · {order.volume_m3} {t('app.m3')}
                      </p>
                      <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                        {order.cargo_category}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {formatTime(order.time_window_start)} – {formatTime(order.time_window_end)}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {formatMoney(order.revenue)} {t('app.currency')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {order.needs_geocoding ? (
                        <button
                          type="button"
                          onClick={() => setLocationTarget(order)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] dark:text-[#EF4444] hover:underline"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {t('orders.missingCoords')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLocationTarget(order)}
                          className="inline-flex items-center gap-1 text-xs text-[#52605B] dark:text-[#94A39E] hover:text-[#065F46] dark:hover:text-[#10B981]"
                          title={t('orders.pickOnMap')}
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {order.latitude.toFixed(4)}, {order.longitude.toFixed(4)}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#0F1412] dark:text-[#F1F5F3] whitespace-nowrap">
                      {t(`orders.statuses.${order.status}`, { defaultValue: order.status })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setLocationTarget(order)}
                          title={t('orders.pickOnMap')}
                          className={`p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] ${
                            order.needs_geocoding
                              ? 'text-[#DC2626] dark:text-[#EF4444]'
                              : 'text-[#0F1412] dark:text-[#F1F5F3]'
                          }`}
                        >
                          <MapPin className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(order)}
                          title={t('app.edit')}
                          className="p-1.5 rounded border border-[#D1D9D6] dark:border-[#23302C] text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(order)}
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

        <div className="px-4 py-3 border-t border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] flex flex-wrap items-center justify-between gap-3 text-sm text-[#52605B] dark:text-[#94A39E]">
          <span>
            {t('orders.pageInfo', { from: fromItem, to: toItem, total })}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-1.5 text-sm text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" />
              {t('orders.prevPage')}
            </button>
            <span>{t('orders.pageCounter', { page, pages: totalPages })}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#131A18] px-3 py-1.5 text-sm text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421] disabled:opacity-50"
            >
              {t('orders.nextPage')}
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                {editingOrder ? t('orders.editTitle') : t('orders.createTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.customerName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.customer_name}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, customer_name: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.externalId')}
                  </label>
                  <input
                    type="text"
                    value={formData.external_id}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, external_id: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                  {t('orders.address')}
                </label>
                <input
                  type="text"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))}
                  className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.weightKg')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={formData.weight_kg}
                    onChange={(e) => setFormData((p) => ({ ...p, weight_kg: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.volumeM3')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={formData.volume_m3}
                    onChange={(e) => setFormData((p) => ({ ...p, volume_m3: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.cargoCategory')}
                  </label>
                  <input
                    type="text"
                    required
                    list="cargo-categories-list"
                    value={formData.cargo_category}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, cargo_category: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                  <datalist id="cargo-categories-list">
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.windowStart')}
                  </label>
                  <input
                    type="time"
                    required
                    value={formData.time_window_start}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, time_window_start: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.windowEnd')}
                  </label>
                  <input
                    type="time"
                    required
                    value={formData.time_window_end}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, time_window_end: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.revenue')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.revenue}
                    onChange={(e) => setFormData((p) => ({ ...p, revenue: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] mb-1">
                    {t('orders.priority')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    required
                    value={formData.priority}
                    onChange={(e) => setFormData((p) => ({ ...p, priority: e.target.value }))}
                    className="w-full rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-3 py-2 text-sm text-[#0F1412] dark:text-[#F1F5F3] focus:border-[#065F46] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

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
                  disabled={savingForm}
                  className="rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-60"
                >
                  {savingForm ? t('app.saving') : t('app.save')}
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
                {t('orders.importTitle')}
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
                  {t('orders.importFileLabel')}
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
                  {importing ? t('orders.importing') : t('orders.importSubmit')}
                </button>
              </div>
            </form>

            {importResult && (
              <div className="border-t border-[#D1D9D6] dark:border-[#23302C] pt-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
                  <CheckCircle2 className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
                  <span>{t('orders.importSummary')}</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#ECFDF5] dark:bg-[#10B981]/10 p-3">
                    <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                      {t('orders.importedCount')}
                    </p>
                    <p className="text-lg font-semibold text-[#065F46] dark:text-[#10B981] mt-0.5">
                      {importResult.imported_count}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] bg-[#F4F7F6] dark:bg-[#0E1412] p-3">
                    <p className="text-xs text-[#52605B] dark:text-[#94A39E]">
                      {t('orders.failedCount')}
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
                  <div className="rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 p-3 text-xs text-[#DC2626] dark:text-[#EF4444] space-y-1 max-h-36 overflow-y-auto">
                    <p className="font-semibold">{t('orders.validationErrors')}:</p>
                    {importResult.errors.map((msg, i) => (
                      <p key={i}>{msg}</p>
                    ))}
                  </div>
                )}

                {geocodingOrders.length > 0 && (
                  <div className="rounded-md border border-[#D1D9D6] dark:border-[#23302C] p-3 space-y-2">
                    <p className="text-xs font-semibold text-[#DC2626] dark:text-[#EF4444]">
                      {t('orders.needsGeocodingList')} ({geocodingOrders.length}):
                    </p>
                    <div className="divide-y divide-[#D1D9D6] dark:divide-[#23302C] max-h-44 overflow-y-auto">
                      {geocodingOrders.map((o) => (
                        <div
                          key={o.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#0F1412] dark:text-[#F1F5F3] truncate">
                              {o.customer_name}
                            </p>
                            {o.address && (
                              <p className="text-[#52605B] dark:text-[#94A39E] truncate">
                                {o.address}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setLocationTarget(o)}
                            className="shrink-0 inline-flex items-center gap-1 rounded border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-2.5 py-1 text-xs font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
                          >
                            <MapPin className="h-3.5 w-3.5 text-[#DC2626] dark:text-[#EF4444]" />
                            {t('orders.pickOnMap')}
                          </button>
                        </div>
                      ))}
                    </div>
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
              {t('orders.deleteConfirmTitle')}
            </h2>
            <p className="text-sm text-[#52605B] dark:text-[#94A39E] mb-5">
              {t('orders.deleteConfirmText', { name: deleteTarget.customer_name })}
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

      {locationTarget && (
        <OrderLocationModal
          order={locationTarget}
          depotCenter={depotCenter}
          onClose={() => setLocationTarget(null)}
          onSaved={handleLocationSaved}
        />
      )}
    </div>
  );
}
