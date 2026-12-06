import api from '../api/client';

export function formatMoney(val) {
  return Number(val || 0).toLocaleString('uk-UA', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function formatTime(val) {
  if (!val) return '—';
  return String(val).slice(0, 5);
}

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function fetchDrivers(userRole) {
  try {
    const res = await api.get('/vehicles/drivers');
    return Array.isArray(res.data) ? res.data : [];
  } catch {
    if (userRole === 'admin') {
      try {
        const res = await api.get('/admin/users', {
          params: { role: 'driver', is_active: true },
        });
        return Array.isArray(res.data) ? res.data : [];
      } catch {
        return [];
      }
    }
    return [];
  }
}
