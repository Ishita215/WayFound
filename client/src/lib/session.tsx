import { MotionConfig } from 'framer-motion';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, queryClient, refresh, useApi } from './api.ts';
import type { Display, User } from './types.ts';

const DEFAULT: Display = { textSize: 'default', highContrast: false, reducedMotion: false, underlineLinks: false, strongFocus: false };
const KEY = 'everyone.display';
const stored = (): Display => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT; } };

interface Session {
  user: User | null; loading: boolean; setUser: (u: User | null) => void; logout: () => Promise<void>;
  display: Display; setDisplay: (patch: Partial<Display>) => void; isSaved: (id: string) => boolean; toggleSaved: (id: string, on?: boolean) => Promise<boolean>;
}
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const me = useApi<{ user: User | null }>('/auth/me');
  const user = me.data?.user ?? null;
  const [display, set] = useState<Display>(stored);

  const setUser = useCallback((u: User | null) => queryClient.setQueryData(['/auth/me'], { user: u }), []);

  // Settings saved with the account win when someone logs in on a new device.
  useEffect(() => { if (user?.accessibilityPreferences?.display) set({ ...DEFAULT, ...user.accessibilityPreferences.display }); /* eslint-disable-next-line */ }, [user?.id]);
  useEffect(() => {
    const d = document.documentElement.dataset;
    d.text = display.textSize; d.contrast = display.highContrast ? 'high' : 'normal'; d.motion = display.reducedMotion ? 'reduce' : 'full';
    d.underline = String(display.underlineLinks); d.focus = display.strongFocus ? 'strong' : 'normal';
    try { localStorage.setItem(KEY, JSON.stringify(display)); } catch { /* Storage can be blocked. The setting still applies to this visit. */ }
  }, [display]);

  const setDisplay = useCallback((patch: Partial<Display>) => {
    const next = { ...display, ...patch };
    set(next);
    if (user) api<{ user: User }>('/me/preferences', { method: 'PATCH', body: { accessibilityPreferences: { display: next } } }).then((r) => setUser(r.user)).catch(() => {});
  }, [display, user, setUser]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    queryClient.clear();
    setUser(null);
  }, [setUser]);

  const toggleSaved = useCallback(async (id: string, on?: boolean) => {
    if (!user) throw new Error('login');
    const save = on ?? !user.savedLocations.includes(id);
    await api(`/me/saved/places/${id}`, { method: save ? 'PUT' : 'DELETE' });
    setUser({ ...user, savedLocations: save ? [...new Set([...user.savedLocations, id])] : user.savedLocations.filter((x) => x !== id) });
    void refresh('/me/');
    return save;
  }, [user, setUser]);

  const value = useMemo<Session>(() => ({
    user, loading: me.isPending, setUser, logout, display, setDisplay, isSaved: (id) => Boolean(user?.savedLocations.includes(id)), toggleSaved,
  }), [user, me.isPending, setUser, logout, display, setDisplay, toggleSaved]);
  return <Ctx.Provider value={value}><MotionConfig reducedMotion={display.reducedMotion ? 'always' : 'user'}>{children}</MotionConfig></Ctx.Provider>;
}
