import axios from 'axios';
import { API_URL, PANEL } from './config';

const TOKEN_KEY = `hms_token_${PANEL}`;
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

const api = axios.create({ baseURL: `${API_URL}/api` });

api.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

/** Listeners so the auth context can react to 401 / forced password change globally. */
const listeners = new Set();
export const onAuthEvent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

api.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const status = err.response?.status;
    const data = err.response?.data || {};
    if (status === 401 && getToken()) listeners.forEach((fn) => fn('logout'));
    if (status === 403 && data.details?.mustChangePassword) listeners.forEach((fn) => fn('mustChangePassword'));
    const e = new Error(data.message || (err.code === 'ERR_NETWORK' ? 'Cannot reach the server. Is the API running on port 5000?' : err.message));
    e.status = status;
    e.data = data;
    return Promise.reject(e);
  },
);

/** Build multipart FormData from a plain object (arrays/objects → JSON, File/Blob kept). */
export function toFormData(obj) {
  const fd = new FormData();
  Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    if (v instanceof File || v instanceof Blob) fd.append(k, v);
    else if (Array.isArray(v) && v.length && v[0] instanceof File) v.forEach((f) => fd.append(k, f));
    else if (typeof v === 'object' && !(v instanceof Date)) fd.append(k, JSON.stringify(v));
    else fd.append(k, v);
  });
  return fd;
}

export default api;
