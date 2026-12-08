import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import { AlertCircle, MapPin, X } from 'lucide-react';
import api, { extractApiError } from '../api/client';
import { createPinIcon, DEFAULT_CENTER, OSM_ATTRIBUTION, OSM_TILE_URL } from '../utils/mapIcons';

function MapClickHandler({ onSelect }) {
  useMapEvents({
    click(e) {
      onSelect([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

export default function OrderLocationModal({ order, depotCenter, onClose, onSaved }) {
  const { t } = useTranslation();
  const hasInitial = order?.latitude != null && order?.longitude != null;
  const [coords, setCoords] = useState(
    hasInitial ? [order.latitude, order.longitude] : null
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (order?.latitude != null && order?.longitude != null) {
      setCoords([order.latitude, order.longitude]);
    } else {
      setCoords(null);
    }
    setError('');
  }, [order]);

  const initialCenter = coords || depotCenter || DEFAULT_CENTER;

  const handleSave = async () => {
    if (!coords) return;
    setError('');
    setSaving(true);
    try {
      const res = await api.patch(`/orders/${order.id}/location`, {
        latitude: Number(coords[0].toFixed(6)),
        longitude: Number(coords[1].toFixed(6)),
      });
      onSaved(res.data);
    } catch (err) {
      setError(extractApiError(err, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D1110]/50 dark:bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-[#131A18] border border-[#D1D9D6] dark:border-[#23302C] rounded-lg shadow-sm p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1412] dark:text-[#F1F5F3]">
              {t('orders.locationModalTitle')}
            </h2>
            <p className="text-sm text-[#52605B] dark:text-[#94A39E] mt-0.5">
              {order.customer_name} — {order.address}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#52605B] dark:text-[#94A39E] hover:text-[#0F1412] dark:hover:text-[#F1F5F3]"
            aria-label={t('app.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-[#FECACA] dark:border-[#EF4444]/40 bg-[#FEF2F2] dark:bg-[#EF4444]/10 px-3 py-2 text-sm text-[#DC2626] dark:text-[#EF4444]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="relative z-0 h-[420px] w-full rounded-md overflow-hidden border border-[#D1D9D6] dark:border-[#23302C]">
          <MapContainer
            center={initialCenter}
            zoom={hasInitial ? 14 : 11}
            className="h-full w-full"
          >
            <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />
            <MapClickHandler onSelect={setCoords} />
            {coords && <Marker position={coords} icon={createPinIcon()} />}
          </MapContainer>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-sm text-[#0F1412] dark:text-[#F1F5F3]">
            <MapPin className="h-4 w-4 text-[#065F46] dark:text-[#10B981]" />
            {coords ? (
              <span>
                {t('orders.selectedCoords')}: {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
              </span>
            ) : (
              <span className="text-[#52605B] dark:text-[#94A39E]">{t('orders.clickMapHint')}</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#CBD5D0] dark:border-[#2A3833] bg-white dark:bg-[#0E1412] px-4 py-2 text-sm font-medium text-[#0F1412] dark:text-[#F1F5F3] hover:bg-[#F4F7F6] dark:hover:bg-[#1A2421]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="button"
              disabled={!coords || saving}
              onClick={handleSave}
              className="rounded-md bg-[#065F46] dark:bg-[#059669] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:hover:bg-[#10B981] disabled:opacity-50"
            >
              {saving ? t('app.saving') : t('app.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
