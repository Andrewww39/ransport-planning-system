import axios from 'axios';

const TOKEN_KEY = 'auth_token';
const PUBLIC_PATHS = new Set(['/login', '/register', '/forgot-password']);

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export function stripTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return value.slice(0, end);
}

const baseURL = stripTrailingSlashes((import.meta.env.VITE_API_URL || '/api').trim());

const api = axios.create({
  baseURL,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const reqUrl = error.config?.url || '';
    if (status === 401 && !reqUrl.includes('/auth/login')) {
      clearToken();
      if (!PUBLIC_PATHS.has(window.location.pathname)) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(err, t) {
  const detail = err?.response?.data?.detail;
  let msg = '';
  if (typeof detail === 'string') {
    msg = detail;
  } else if (Array.isArray(detail) && detail.length > 0) {
    msg = detail.map((item) => item?.msg || '').filter(Boolean).join('; ');
  }
  msg = msg.replace(/^Value error,\s*/i, '').trim();
  if (!msg) {
    return t('app.errorGeneric');
  }
  return t(`errors.${msg}`, { defaultValue: msg });
}

export default api;
