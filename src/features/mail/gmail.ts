import { AUTOMATIC_SENDER, analyzeMail, clip, senderName, startOfDay, type MailKind } from './detect';

/**
 * Lectura de Gmail desde el dispositivo (solo lectura, permiso gmail.readonly). Usa la API de Gmail en
 * www.googleapis.com, el mismo dominio ya autorizado para Drive. Nada de lo leído se guarda ni se envía a otro lugar:
 * el resultado vive solo en la memoria de la pantalla.
 */
const API = 'https://www.googleapis.com/gmail/v1/users/me';
const MAX_THREADS = 150;
const PARALLEL = 6;

export class MailAuthError extends Error {
  constructor() {
    super('Google pide confirmar el permiso de lectura del correo.');
  }
}

export interface MailItem {
  threadId: string;
  subject: string;
  from: string;
  received: number;
  kind: MailKind | null;
  date: number | null;
  snippets: string[];
}

export interface MailScan {
  account: string;
  since: number;
  /** Con señales de compromiso, plazo, pago o pedido. */
  pending: MailItem[];
  /** Escritos por una persona, sin señales claras: se listan para que nada se pierda. */
  others: MailItem[];
}

interface Part {
  mimeType?: string;
  body?: { data?: string };
  parts?: Part[];
  headers?: { name: string; value: string }[];
}

interface GmailMessage {
  id: string;
  threadId: string;
  internalDate: string;
  payload?: Part;
}

async function get<T>(token: string, path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, referrerPolicy: 'no-referrer' });
  if (r.status === 401 || r.status === 403) throw new MailAuthError();
  if (!r.ok) throw new Error(`Gmail respondió ${r.status}. Intenta de nuevo en un momento.`);
  return (await r.json()) as T;
}

export function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Texto del correo: la parte text/plain, o la HTML convertida a texto si no hay. */
export function plainBody(part: Part | undefined): string {
  const find = (p: Part | undefined, type: string): string | null => {
    if (!p) return null;
    if (p.mimeType === type && p.body?.data) return decodeBase64Url(p.body.data);
    for (const c of p.parts ?? []) {
      const r = find(c, type);
      if (r !== null) return r;
    }
    return null;
  };
  const plain = find(part, 'text/plain');
  if (plain !== null) return plain;
  const html = find(part, 'text/html');
  return html !== null ? htmlToText(html) : '';
}

function header(m: GmailMessage, name: string): string {
  return m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
}

async function inBatches<T, R>(items: T[], fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PARALLEL) out.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(fn))));
  return out;
}

/** Revisa los correos de la bandeja de entrada de los últimos `days` días. */
export async function scanMail(token: string, days: number, now = new Date()): Promise<MailScan> {
  const profile = await get<{ emailAddress: string }>(token, '/profile');
  const since = startOfDay(new Date(now.getTime() - days * 24 * 60 * 60 * 1000)).getTime();
  const q = `in:inbox -from:me after:${Math.floor(since / 1000)} -category:promotions -category:social -category:forums -category:purchases`;

  // La lista viene de la más reciente a la más antigua: se toma el último mensaje de cada conversación.
  const ids: { id: string; threadId: string }[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ q, maxResults: '100' });
    if (pageToken) params.set('pageToken', pageToken);
    const page = await get<{ messages?: { id: string; threadId: string }[]; nextPageToken?: string }>(token, `/messages?${params}`);
    for (const m of page.messages ?? []) {
      if (seen.has(m.threadId)) continue;
      seen.add(m.threadId);
      ids.push(m);
    }
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < MAX_THREADS);

  const messages = await inBatches(ids.slice(0, MAX_THREADS), (m) => get<GmailMessage>(token, `/messages/${encodeURIComponent(m.id)}?format=full`));
  const me = profile.emailAddress.toLowerCase();
  const pending: MailItem[] = [];
  const others: MailItem[] = [];
  for (const m of messages) {
    const from = header(m, 'From');
    if (from.toLowerCase().includes(me)) continue;
    if (header(m, 'List-Unsubscribe')) continue; // boletines y envíos masivos
    const automatic = AUTOMATIC_SENDER.test(from);
    const subject = header(m, 'Subject');
    const received = new Date(Number(m.internalDate));
    const a = analyzeMail(subject, plainBody(m.payload), received, automatic, now);
    const base = { threadId: m.threadId, subject: clip(subject || '(sin asunto)', 120), from: senderName(from), received: received.getTime() };
    if (a) pending.push({ ...base, kind: a.kind, date: a.date, snippets: a.snippets });
    else if (!automatic) others.push({ ...base, kind: null, date: null, snippets: [] });
  }
  const newest = (a: MailItem, b: MailItem) => b.received - a.received;
  return { account: profile.emailAddress, since, pending: pending.sort(newest), others: others.sort(newest) };
}

/** Enlace al correo en Gmail, con la cuenta correcta si hay varias abiertas. */
export function gmailLink(account: string, threadId: string): string {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}#all/${encodeURIComponent(threadId)}`;
}
