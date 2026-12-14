import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { getToken, setToken, onAuthEvent } from './api';
import { ROLE } from './config';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); setLoading(false); return null; }
    try {
      const r = await api.get('/auth/me');
      setUser(r.data);
      return r.data;
    } catch {
      setToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => onAuthEvent((evt) => {
    if (evt === 'logout') { setToken(null); setUser(null); }
    if (evt === 'mustChangePassword') setUser((u) => (u ? { ...u, mustChangePassword: true } : u));
  }), []);

  /** Logs in against this panel's role only. */
  const login = useCallback(async (email, password) => {
    const r = await api.post('/auth/login', { role: ROLE, email, password });
    setToken(r.data.token);
    setUser({ ...r.data.user, mustChangePassword: r.data.mustChangePassword });
    return r.data;
  }, []);

  /** Accept a session returned by register/verify/change-password endpoints. */
  const acceptSession = useCallback((session) => {
    setToken(session.token);
    setUser({ ...session.user, mustChangePassword: session.mustChangePassword });
  }, []);

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const value = useMemo(() => ({ user, loading, login, logout, refresh, acceptSession, setUser }), [user, loading, login, logout, refresh, acceptSession]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

/** Staff designation helpers (mirror backend rules). */
export const isReceptionist = (u) => u?.role === 'STAFF' && /recept|front\s*desk/i.test(u.designation || '');
export const isPharmacist = (u) => u?.role === 'STAFF' && /pharmac/i.test(u.designation || '');
export const isLabStaff = (u) => u?.role === 'STAFF' && /lab/i.test(u.designation || '');
export const isWardStaff = (u) => u?.role === 'STAFF' && /nurse|recept|front\s*desk|ward/i.test(u.designation || '');
