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
    <div className="fixed inset-0 z-50 bg-[#0D1110]/50 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white border border-[#E2E8E5] rounded-lg p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1412]">
              {t('orders.locationModalTitle')}
            </h2>
            <p className="text-sm text-[#52605B] mt-0.5">
              {order.customer_name} — {order.address}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#52605B] hover:text-[#0F1412]"
            aria-label={t('app.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="relative z-0 h-[420px] w-full rounded-md overflow-hidden border border-[#E2E8E5]">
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
          <div className="flex items-center gap-2 text-sm text-[#0F1412]">
            <MapPin className="h-4 w-4 text-[#065F46]" />
            {coords ? (
              <span>
                {t('orders.selectedCoords')}: {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
              </span>
            ) : (
              <span className="text-[#52605B]">{t('orders.clickMapHint')}</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#CBD5D0] bg-white px-4 py-2 text-sm font-medium text-[#0F1412] hover:bg-[#F8FAF9]"
            >
              {t('app.cancel')}
            </button>
            <button
              type="button"
              disabled={!coords || saving}
              onClick={handleSave}
              className="rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] disabled:opacity-50"
            >
              {saving ? t('app.saving') : t('app.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
