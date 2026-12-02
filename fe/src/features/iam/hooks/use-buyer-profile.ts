import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { clearSession, setSession } from '../../../api/client';
import { profileService } from '../services/profile-service';
import type { BuyerProfile, ChangePasswordInput, ProfileUpdateInput } from '../types/profile-types';

export function useBuyerProfile() {
  const auth = useAuth();
  const [profile, setProfile] = useState<BuyerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const locked = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void profileService.get(controller.signal).then(result => {
      if (!controller.signal.aborted) setProfile(result.data);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được hồ sơ.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  async function mutate(work: () => Promise<void>) {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(''); setNotice('');
    try { await work(); return true; }
    catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'Thao tác chưa thành công.'); return false; }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  const save = (input: ProfileUpdateInput) => mutate(async () => {
    const result = await profileService.update(input);
    if (!mounted.current) return;
    setProfile(result.data); setNotice(result.message);
    if (auth.session) window.dispatchEvent(new CustomEvent('nexus:session', { detail: {
      ...auth.session, user: { ...auth.session.user, name: result.data.fullName },
    } }));
  });
  const changePassword = (input: ChangePasswordInput) => mutate(async () => {
    const result = await profileService.changePassword(input);
    setSession(null); sessionStorage.setItem('nexus:logged_out', '1');
    if (mounted.current) { setNotice(result.message); setPasswordChanged(true); }
  });
  const logout = () => mutate(() => auth.logout());
  const login = () => { clearSession(); window.location.hash = '/login'; };
  return { profile, loading, error, notice, busy, passwordChanged, save, changePassword, logout, login,
    retry: () => setAttempt(value => value + 1) };
}
