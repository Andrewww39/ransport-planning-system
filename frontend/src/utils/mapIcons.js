import L from 'leaflet';

export const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
export const DEFAULT_CENTER = [50.4501, 30.5234];

export function createDepotIcon() {
  return L.divIcon({
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
    html: `<div style="width:32px;height:32px;border-radius:6px;background:#1E293B;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.35);">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/>
        <path d="M6 18h12"/>
        <path d="M6 14h12"/>
      </svg>
    </div>`,
  });
}

export function createStopIcon(num, status) {
  let bg = '#1E293B';
  if (status === 'delivered') bg = '#64748B';
  if (status === 'failed') bg = '#DC2626';
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2px solid #FFFFFF;color:#FFFFFF;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.35);">${num}</div>`,
  });
}

export function createPinIcon() {
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#1E293B;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(15,23,42,0.35);">
      <div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div>
    </div>`,
  });
}
