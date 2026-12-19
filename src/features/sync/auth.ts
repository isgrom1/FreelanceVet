import { DRIVE_SCOPE, GMAIL_SCOPE, GOOGLE_CLIENT_ID, redirectUri } from './config';
import { APP_ID } from '@/lib/identity';

/**
 * Autorización con Google sin bibliotecas externas: la app abre la página de Google en la misma ventana y Google
 * la devuelve con un permiso temporal (1 hora) en la dirección (#access_token=…). El permiso queda solo en esta
 * sesión del navegador (sessionStorage) y nunca dentro de los datos, respaldos ni exportaciones.
 */
const TOKEN_KEY = `${APP_ID}-drive-token`;
const STATE_KEY = `${APP_ID}-oauth-state`;
const RESULT_KEY = `${APP_ID}-drive-result`;
const SILENT_KEY = `${APP_ID}-drive-silent-at`;
/** El permiso de lectura de Gmail se guarda aparte: así nunca reemplaza al de Drive (que puede ser de otra cuenta). */
const MAIL_TOKEN_KEY = `${APP_ID}-mail-token`;

export type AuthPurpose = 'sync' | 'restore' | 'mail';

interface PendingState {
  state: string;
  purpose: AuthPurpose;
  silent: boolean;
  at: number;
}

interface StoredToken {
  token: string;
  exp: number;
}

export interface AuthResult {
  purpose: AuthPurpose;
  ok: boolean;
  silent: boolean;
  error?: string;
}

function randomState(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function authUrl(opts: { state: string; silent?: boolean; hint?: string; chooseAccount?: boolean; scope?: string }): string {
  const p = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: opts.scope ?? DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state: opts.state,
  });
  if (opts.hint) p.set('login_hint', opts.hint);
  if (opts.silent) p.set('prompt', 'none');
  else if (opts.chooseAccount) p.set('prompt', 'select_account');
  return `https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`;
}

/** Abre la página de Google. La app se recarga al volver. */
export function startAuth(opts: { purpose: AuthPurpose; silent?: boolean; hint?: string; chooseAccount?: boolean }): void {
  const pending: PendingState = { state: randomState(), purpose: opts.purpose, silent: !!opts.silent, at: Date.now() };
  localStorage.setItem(STATE_KEY, JSON.stringify(pending));
  if (opts.silent) localStorage.setItem(SILENT_KEY, String(Date.now()));
  const scope = opts.purpose === 'mail' ? GMAIL_SCOPE : DRIVE_SCOPE;
  location.assign(authUrl({ state: pending.state, silent: opts.silent, hint: opts.hint, chooseAccount: opts.chooseAccount, scope }));
}

/**
 * Se llama antes de mostrar la app: si la dirección trae la respuesta de Google, guarda el permiso, limpia la
 * dirección y deja la app en la pantalla que corresponde. Devuelve true si había una respuesta.
 */
export function consumeAuthRedirect(): boolean {
  const hash = location.hash.replace(/^#/, '');
  if (!hash || hash.startsWith('/')) return false;
  const p = new URLSearchParams(hash);
  if (!p.has('state') || !(p.has('access_token') || p.has('error'))) return false;
  let pending: PendingState | null = null;
  try {
    pending = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as PendingState | null;
  } catch {
    pending = null;
  }
  localStorage.removeItem(STATE_KEY);
  const purpose: AuthPurpose = pending?.purpose ?? 'sync';
  const token = p.get('access_token');
  const valid = !!pending && pending.state === p.get('state') && Date.now() - pending.at < 15 * 60_000;
  let result: AuthResult;
  if (valid && token) {
    const exp = Date.now() + (Number(p.get('expires_in')) || 3600) * 1000;
    sessionStorage.setItem(purpose === 'mail' ? MAIL_TOKEN_KEY : TOKEN_KEY, JSON.stringify({ token, exp } satisfies StoredToken));
    result = { purpose, ok: true, silent: !!pending?.silent };
  } else {
    result = { purpose, ok: false, silent: !!pending?.silent, error: valid ? (p.get('error') ?? 'unknown') : 'state' };
  }
  sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  const target = purpose === 'mail' ? '#/correo' : purpose === 'restore' || pending?.silent ? '#/' : '#/ajustes/sincronizacion';
  history.replaceState(null, '', location.pathname + location.search + target);
  return true;
}

/** Resultado de la última vuelta desde Google (se entrega una sola vez). */
export function takeAuthResult(purpose?: AuthPurpose): AuthResult | null {
  const raw = sessionStorage.getItem(RESULT_KEY);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as AuthResult;
    if (purpose && r.purpose !== purpose) return null;
    sessionStorage.removeItem(RESULT_KEY);
    return r;
  } catch {
    sessionStorage.removeItem(RESULT_KEY);
    return null;
  }
}

export function peekAuthPurpose(): AuthPurpose | null {
  try {
    return (JSON.parse(sessionStorage.getItem(RESULT_KEY) ?? 'null') as AuthResult | null)?.purpose ?? null;
  } catch {
    return null;
  }
}

function readToken(key: string): string | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(key) ?? 'null') as StoredToken | null;
    if (t && t.exp - Date.now() > 60_000) return t.token;
  } catch {
    /* sin permiso */
  }
  return null;
}

/** Permiso de Drive vigente (con al menos un minuto de margen) o null. */
export function getToken(): string | null {
  return readToken(TOKEN_KEY);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

/** Permiso de lectura de Gmail vigente o null. Solo en esta sesión del navegador; nunca en los datos. */
export function getMailToken(): string | null {
  return readToken(MAIL_TOKEN_KEY);
}

export function clearMailToken(): void {
  sessionStorage.removeItem(MAIL_TOKEN_KEY);
}

/** Para no abrir Google en silencio una y otra vez: como máximo cada 20 minutos. */
export function silentAuthAllowed(): boolean {
  const last = Number(localStorage.getItem(SILENT_KEY) ?? 0);
  return Date.now() - last > 20 * 60_000;
}

/** Solo para pruebas. */
export function setMailTokenForTests(token: string | null): void {
  if (token) sessionStorage.setItem(MAIL_TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + 3600_000 }));
  else sessionStorage.removeItem(MAIL_TOKEN_KEY);
}

export function setTokenForTests(token: string | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + 3600_000 }));
  else sessionStorage.removeItem(TOKEN_KEY);
}
