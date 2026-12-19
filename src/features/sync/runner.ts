import { create } from 'zustand';
import { useDataStore } from '@/data/store';
import { friendlyError } from '@/data/errors';
import { createDriveApi, DriveAuthError, type DriveApi } from './drive';
import { clearToken, getToken, silentAuthAllowed, startAuth, takeAuthResult } from './auth';
import { syncAvailable } from './config';
import { getSyncConfig, setSyncConfig, SyncKeyMismatchError, syncNow, type SyncResult } from './engine';

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'needsAuth' | 'mismatch' | 'error';

interface SyncState {
  phase: SyncPhase;
  lastSyncAt?: string;
  account?: string;
  message?: string;
  last?: SyncResult;
}

export const useSyncState = create<SyncState>(() => ({ phase: 'off' }));

let apiFactory: () => DriveApi = () => createDriveApi(getToken);
/** Solo para pruebas: reemplaza la API de Drive. */
export function setDriveApiForTests(f: (() => DriveApi) | null): void {
  apiFactory = f ?? (() => createDriveApi(getToken));
}
export function driveApi(): DriveApi {
  return apiFactory();
}

let running: Promise<void> | null = null;
let applying = false;
let dirty = false;
let firstDone = false;

/** Sincroniza ahora (una sola a la vez). `force`: revisa todo aunque Drive no haya cambiado. */
export function runSync(force = false): Promise<void> {
  if (running) return running;
  if (force) dirty = true;
  running = (async () => {
    const cfg = await getSyncConfig();
    if (!cfg?.enabled) {
      useSyncState.setState({ phase: 'off' });
      return;
    }
    if (!getToken()) {
      useSyncState.setState({ phase: 'needsAuth', lastSyncAt: cfg.lastSyncAt, account: cfg.account });
      return;
    }
    useSyncState.setState({ phase: 'syncing', message: undefined });
    applying = true;
    const full = dirty || !firstDone;
    dirty = false;
    try {
      const api = driveApi();
      const res = await syncNow(api, { full });
      firstDone = true;
      let next = await getSyncConfig();
      if (next && !next.account) {
        const account = await api.accountEmail();
        if (account) await setSyncConfig((next = { ...next, account }));
      }
      useSyncState.setState({ phase: 'idle', lastSyncAt: next?.lastSyncAt, account: next?.account, last: res });
    } catch (e) {
      if (e instanceof DriveAuthError) {
        clearToken();
        useSyncState.setState({ phase: 'needsAuth' });
      } else if (e instanceof SyncKeyMismatchError) {
        useSyncState.setState({ phase: 'mismatch', message: e.message });
      } else {
        dirty = true;
        useSyncState.setState({ phase: 'error', message: friendlyError(e) });
      }
    } finally {
      applying = false;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/**
 * Al abrir la app (antes de desbloquear): si la sincronización está activa y no hay permiso vigente, pasa por
 * Google en silencio para obtenerlo, así al desbloquear ya se puede sincronizar sin pedir nada.
 */
export async function maybeSilentAuth(): Promise<void> {
  if (!syncAvailable() || getToken() || !navigator.onLine) return;
  const result = takeAuthResult('sync');
  if (result && !result.ok) return; // Google pidió elegir la cuenta o volver a autorizar: se hará desde Ajustes.
  const cfg = await getSyncConfig();
  if (!cfg?.enabled || !cfg.autoConnect || !silentAuthAllowed()) return;
  startAuth({ purpose: 'sync', silent: true, hint: cfg.account });
}

/** Sincronización automática mientras la app está desbloqueada. Devuelve la función para detenerla. */
export function startAutoSync(): () => void {
  if (!syncAvailable()) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void runSync(), ms);
  };
  void getSyncConfig().then((cfg) => {
    useSyncState.setState({ phase: cfg?.enabled ? (getToken() ? 'idle' : 'needsAuth') : 'off', lastSyncAt: cfg?.lastSyncAt, account: cfg?.account });
    if (cfg?.enabled) soon(500);
  });
  const unsub = useDataStore.subscribe((s, prev) => {
    if (s.tables === prev.tables || applying || s.status !== 'ready') return;
    dirty = true;
    soon(15_000);
  });
  const iv = setInterval(() => void runSync(), 5 * 60_000);
  const onVis = () => {
    if (document.visibilityState === 'hidden' && dirty) void runSync();
    if (document.visibilityState === 'visible') soon(1_000);
  };
  document.addEventListener('visibilitychange', onVis);
  return () => {
    clearTimeout(timer);
    clearInterval(iv);
    unsub();
    document.removeEventListener('visibilitychange', onVis);
  };
}
