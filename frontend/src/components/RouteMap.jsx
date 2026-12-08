import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { formatTime } from '../utils/format';
import {
  createDepotIcon,
  createStopIcon,
  DEFAULT_CENTER,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
} from '../utils/mapIcons';

function FitRouteBounds({ points }) {
  const map = useMap();

  useEffect(() => {
    if (!points || points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 13);
      return;
    }
    const bounds = L.latLngBounds(points);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36] });
    }
  }, [map, points]);

  return null;
}

export default function RouteMap({ depot, stops, geometry, heightClass = 'h-[520px]' }) {
  const { t } = useTranslation();

  const linePositions = useMemo(() => {
    const coords = geometry?.coordinates;
    if (!Array.isArray(coords)) return [];
    return coords
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map(([lon, lat]) => [lat, lon]);
  }, [geometry]);

  const validStops = useMemo(
    () =>
      (stops || []).filter(
        (s) => s.latitude != null && s.longitude != null
      ),
    [stops]
  );

  const depotPos =
    depot?.lat != null && depot?.lon != null ? [depot.lat, depot.lon] : null;

  const boundsPoints = useMemo(() => {
    const pts = [];
    if (depotPos) pts.push(depotPos);
    validStops.forEach((s) => pts.push([s.latitude, s.longitude]));
    linePositions.forEach((p) => pts.push(p));
    return pts;
  }, [depotPos, validStops, linePositions]);

  const depotIcon = useMemo(() => createDepotIcon(), []);

  return (
    <div
      className={`relative z-0 ${heightClass} w-full rounded-md overflow-hidden border border-[#D1D9D6] dark:border-[#23302C]`}
    >
      <MapContainer
        center={depotPos || DEFAULT_CENTER}
        zoom={12}
        className="h-full w-full"
      >
        <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />
        <FitRouteBounds points={boundsPoints} />

        {linePositions.length > 1 && (
          <Polyline
            positions={linePositions}
            pathOptions={{ color: '#065F46', weight: 4, opacity: 0.85 }}
          />
        )}

        {depotPos && (
          <Marker position={depotPos} icon={depotIcon}>
            <Popup>
              <div className="text-sm text-[#0F1412]">
                <p className="font-semibold">{t('routeDetail.depotLabel')}</p>
                <p className="text-xs text-[#52605B] mt-0.5">{depot.address}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {validStops.map((stop, idx) => {
          const num = stop.sequence_number || idx + 1;
          return (
            <Marker
              key={stop.id || stop.order_id}
              position={[stop.latitude, stop.longitude]}
              icon={createStopIcon(num, stop.status)}
            >
              <Popup>
                <div className="text-xs text-[#0F1412] space-y-1 min-w-[180px]">
                  <p className="font-semibold text-sm">
                    #{num} {stop.customer_name}
                  </p>
                <p className="text-[#52605B]">{stop.address}</p>
                <p>
                  {t('routeDetail.popupWeight')}: {stop.weight_kg} {t('app.kg')}
                </p>
                <p>
                  {t('routeDetail.popupWindow')}: {formatTime(stop.time_window_start)} –{' '}
                  {formatTime(stop.time_window_end)}
                </p>
                <p>
                  {t('routeDetail.popupEta')}: {formatTime(stop.estimated_arrival)}
                </p>
              </div>
            </Popup>
          </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
