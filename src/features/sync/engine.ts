import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import * as C from '@/lib/crypto';
import { getAllBlobIds, getAllRecords, getBlob, getMeta, putBlob, setMeta, type StoredRecord } from '@/lib/idb';
import { nowISO } from '@/lib/ids';
import { APP_VERSION, DEFAULT_APP_NAME } from '@/lib/platform';
import { aadFor, applySyncChanges, LOCAL_ONLY_TABLES, SYNC_TOMBSTONES_KEY } from '@/data/repo';
import { currentDataVersion, DATA_VERSION_KEY, migrationsFrom, type RawTables } from '@/data/migrations';
import { schemas, TABLES, type TableName } from '@/data/schema';
import { allOf, useDataStore } from '@/data/store';
import { getDek } from '@/data/vaultKey';
import { UserError } from '@/data/errors';
import type { ParsedBackup } from '@/features/backup/backup';
import type { DriveApi } from './drive';
import { APP_ID } from '@/lib/identity';

export const SYNC_FORMAT = `${APP_ID}-sync`;
const SYNC_VERSION = 1;
export const SYNC_CONFIG_KEY = 'syncConfig';
/** Las eliminaciones se recuerdan un año (suficiente para que todos los dispositivos se enteren). */
const TOMBSTONE_DAYS = 365;

export interface SyncConfig {
  enabled: boolean;
  fileId?: string;
  /** Versión del archivo en Drive después de la última sincronización. */
  remoteVersion?: string;
  lastSyncAt?: string;
  account?: string;
  autoConnect: boolean;
}

interface RowJson {
  t: string;
  id: string;
  rev: number;
  iv: string;
  ct: string;
}

export interface SyncFile {
  format: typeof SYNC_FORMAT;
  version: number;
  dataVersion: number;
  appVersion: string;
  updatedAt: string;
  header: C.VaultHeader;
  rows: RowJson[];
  tombstones: Record<string, string>;
  /** Archivos adjuntos ya subidos: id del archivo cifrado → id en Drive. */
  blobs: Record<string, string>;
}

export class SyncKeyMismatchError extends Error {
  constructor() {
    super('En tu Google Drive hay datos de otra cuenta de FreelanceVet (creada en otro dispositivo).');
    this.name = 'SyncKeyMismatchError';
  }
}

export class SyncFormatError extends UserError {}

export async function getSyncConfig(): Promise<SyncConfig | undefined> {
  return getMeta<SyncConfig>(SYNC_CONFIG_KEY);
}

export async function setSyncConfig(cfg: SyncConfig | undefined): Promise<void> {
  await setMeta(SYNC_CONFIG_KEY, cfg);
}

// ---------------------------------------------------------------------------
// Archivo de sincronización
// ---------------------------------------------------------------------------
export function encodeSyncFile(f: SyncFile): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(f)), { level: 6 });
}

export function decodeSyncFile(bytes: Uint8Array): SyncFile {
  let f: SyncFile;
  try {
    f = JSON.parse(strFromU8(gunzipSync(bytes))) as SyncFile;
  } catch {
    throw new SyncFormatError('El archivo de sincronización en Google Drive está dañado.');
  }
  if (f?.format !== SYNC_FORMAT || !Array.isArray(f.rows) || !f.header) throw new SyncFormatError('El archivo en Google Drive no es de FreelanceVet.');
  if (f.version > SYNC_VERSION || f.dataVersion > currentDataVersion())
    throw new SyncFormatError(`Otro dispositivo ya usa una versión más nueva de ${DEFAULT_APP_NAME}. Cierra la app por completo y vuelve a abrirla con conexión a Internet para que se actualice.`);
  f.tombstones ??= {};
  f.blobs ??= {};
  return f;
}

const toRow = (r: StoredRecord): RowJson => ({ t: r.t, id: r.id, rev: r.rev, iv: C.toB64(r.iv), ct: C.toB64(r.ct) });
const fromRow = (r: RowJson): StoredRecord => ({ t: r.t, id: r.id, rev: r.rev, iv: C.fromB64(r.iv), ct: C.fromB64(r.ct).buffer });

function pruneTombstones(t: Record<string, string>): Record<string, string> {
  const limit = new Date(Date.now() - TOMBSTONE_DAYS * 86_400_000).toISOString();
  return Object.fromEntries(Object.entries(t).filter(([, at]) => at >= limit));
}

export function mergeTombstones(...all: Array<Record<string, string> | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of all) for (const [k, at] of Object.entries(t ?? {})) if (!out[k] || out[k] < at) out[k] = at;
  return pruneTombstones(out);
}

async function buildSyncFile(blobs: Record<string, string>, previous?: SyncFile): Promise<SyncFile> {
  const header = await getMeta<C.VaultHeader>('vault');
  if (!header) throw new UserError('No hay una cuenta en este dispositivo.');
  const rows = (await getAllRecords()).filter((r) => !LOCAL_ONLY_TABLES.has(r.t)).map(toRow);
  // Registros de tablas que esta versión de la app aún no conoce (creados en un dispositivo ya actualizado): se conservan.
  const have = new Set(rows.map((r) => `${r.t}:${r.id}`));
  for (const r of previous?.rows ?? []) if (!(r.t in schemas) && !have.has(`${r.t}:${r.id}`)) rows.push(r);
  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    dataVersion: (await getMeta<number>(DATA_VERSION_KEY)) ?? currentDataVersion(),
    appVersion: APP_VERSION,
    updatedAt: nowISO(),
    header,
    rows,
    tombstones: mergeTombstones(await getMeta<Record<string, string>>(SYNC_TOMBSTONES_KEY)),
    blobs,
  };
}

/** Convierte el archivo de Drive en un respaldo, para usarlo con la pantalla de restauración. */
export function syncFileAsBackup(f: SyncFile): ParsedBackup {
  return {
    manifest: {
      format: `${APP_ID}-backup`,
      version: 1,
      appVersion: f.appVersion,
      createdAt: f.updatedAt,
      header: f.header,
      recordCount: f.rows.length,
      blobCount: 0,
      includesAttachments: false,
      recordsSha256: '',
      dataVersion: f.dataVersion,
    },
    rows: f.rows.map(fromRow),
    blobs: [],
  };
}

// ---------------------------------------------------------------------------
// Combinación
// ---------------------------------------------------------------------------
type Rec = Record<string, unknown> & { id: string; rev: number };

/** Devuelve true si `a` es más reciente que `b` (fecha de modificación, luego revisión; empate estable). */
export function isNewer(a: Rec, b: Rec): boolean {
  const ua = String(a.updatedAt ?? '');
  const ub = String(b.updatedAt ?? '');
  if (ua !== ub) return ua > ub;
  const ra = Number(a.rev ?? 0);
  const rb = Number(b.rev ?? 0);
  if (ra !== rb) return ra > rb;
  return JSON.stringify(a) > JSON.stringify(b);
}

export interface MergePlan {
  /** Registros del otro dispositivo que reemplazan o se agregan a los de este. */
  localPuts: Array<[string, Rec]>;
  /** Registros de este dispositivo que el otro eliminó. */
  localDels: string[];
  /** true si Drive debe actualizarse con lo de este dispositivo. */
  remoteChanged: boolean;
  tombstones: Record<string, string>;
}

/** Combina por registro (`tabla:id`): gana la versión más reciente; una eliminación gana si es posterior a la última edición. */
export function planMerge(
  local: Map<string, Rec>,
  remote: Map<string, Rec>,
  localTombs: Record<string, string>,
  remoteTombs: Record<string, string>,
): MergePlan {
  const tombs = mergeTombstones(localTombs, remoteTombs);
  const plan: MergePlan = { localPuts: [], localDels: [], remoteChanged: false, tombstones: tombs };
  const keys = new Set([...local.keys(), ...remote.keys()]);
  for (const k of keys) {
    const l = local.get(k);
    const r = remote.get(k);
    let winner: Rec | undefined = l && r ? (isNewer(r, l) ? r : l) : (l ?? r);
    const deletedAt = tombs[k];
    if (winner && deletedAt && deletedAt >= String(winner.updatedAt ?? '')) winner = undefined;
    if (winner === undefined) {
      if (l) plan.localDels.push(k);
      if (r) plan.remoteChanged = true;
    } else if (winner === r && r !== l) {
      if (!l || isNewer(r, l)) plan.localPuts.push([k, r]);
      else plan.remoteChanged = true;
    } else {
      if (!r || isNewer(l!, r)) plan.remoteChanged = true;
    }
  }
  for (const k of Object.keys(tombs)) if (remoteTombs[k] !== tombs[k]) plan.remoteChanged = true;
  return plan;
}

function splitKey(k: string): [TableName, string] {
  const i = k.indexOf(':');
  return [k.slice(0, i) as TableName, k.slice(i + 1)];
}

function localRecords(): Map<string, Rec> {
  const out = new Map<string, Rec>();
  const tables = useDataStore.getState().tables;
  for (const t of TABLES) {
    if (LOCAL_ONLY_TABLES.has(t)) continue;
    for (const [id, rec] of tables[t] as Map<string, unknown>) out.set(`${t}:${id}`, rec as Rec);
  }
  return out;
}

/** Descifra el contenido de Drive con la clave de este dispositivo (falla si es de otra cuenta). */
async function remoteRecords(f: SyncFile): Promise<{ recs: Map<string, Rec>; issues: number }> {
  const dek = getDek();
  const recs = new Map<string, Rec>();
  let issues = 0;
  const sample = f.rows.find((r) => r.t === 'profile') ?? f.rows[0];
  if (sample) {
    try {
      await C.openJson(dek, aadFor(sample.t, sample.id), { iv: C.fromB64(sample.iv), ct: C.fromB64(sample.ct).buffer });
    } catch {
      throw new SyncKeyMismatchError();
    }
  }
  const raw = Object.fromEntries(TABLES.map((t) => [t, new Map()])) as RawTables;
  await Promise.all(
    f.rows.map(async (row) => {
      if (!(row.t in schemas) || LOCAL_ONLY_TABLES.has(row.t)) return;
      try {
        const rec = await C.openJson<Rec>(dek, aadFor(row.t, row.id), { iv: C.fromB64(row.iv), ct: C.fromB64(row.ct).buffer });
        raw[row.t as TableName].set(row.id, rec);
      } catch {
        issues++;
      }
    }),
  );
  // Datos de un dispositivo con una versión anterior de la app: se adaptan sin cambiar su fecha de modificación.
  for (const m of migrationsFrom(f.dataVersion ?? 1)) m.run(raw);
  for (const t of TABLES) for (const [id, rec] of raw[t]) recs.set(`${t}:${id}`, rec as Rec);
  return { recs, issues };
}

// ---------------------------------------------------------------------------
// Sincronización completa
// ---------------------------------------------------------------------------
export interface SyncResult {
  received: number;
  deleted: number;
  uploaded: boolean;
  blobsUp: number;
  blobsDown: number;
  issues: number;
  created: boolean;
}

function referencedBlobIds(): Set<string> {
  const ids = new Set<string>();
  for (const a of allOf('attachments')) {
    ids.add(a.blobId);
    if (a.thumbBlobId) ids.add(a.thumbBlobId);
  }
  return ids;
}

function packBlob(iv: Uint8Array, ct: ArrayBuffer): Uint8Array {
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return out;
}

async function syncBlobs(api: DriveApi, manifest: Record<string, string>): Promise<{ up: number; down: number; manifest: Record<string, string> }> {
  const next = { ...manifest };
  const local = new Set(await getAllBlobIds());
  let up = 0;
  let down = 0;
  for (const id of referencedBlobIds()) {
    if (local.has(id) && !next[id]) {
      const b = await getBlob(id);
      if (!b) continue;
      next[id] = await api.uploadBlob(id, packBlob(b.iv, b.ct));
      up++;
    } else if (!local.has(id) && next[id]) {
      const data = await api.download(next[id]);
      const iv = new Uint8Array(new ArrayBuffer(12));
      iv.set(data.subarray(0, 12));
      const ct = data.slice(12).buffer as ArrayBuffer;
      await putBlob({ id, iv, ct, size: ct.byteLength });
      down++;
    }
  }
  return { up, down, manifest: next };
}

/**
 * Sincroniza este dispositivo con Google Drive: descarga lo del otro dispositivo, combina, guarda aquí y sube
 * el resultado. Si otro dispositivo escribió mientras tanto, vuelve a combinar (hasta 3 intentos).
 */
export async function syncNow(api: DriveApi, opts: { full?: boolean } = { full: true }): Promise<SyncResult> {
  const cfg = (await getSyncConfig()) ?? { enabled: true, autoConnect: true };
  const result: SyncResult = { received: 0, deleted: 0, uploaded: false, blobsUp: 0, blobsDown: 0, issues: 0, created: false };

  let fileId = cfg.fileId;
  let version = fileId ? await api.fileVersion(fileId) : null;
  if (!version) {
    const found = await api.findSyncFile();
    fileId = found?.id;
    version = found?.version ?? null;
  }

  // Nada cambió en Drive ni en este dispositivo desde la última vez.
  if (!opts.full && fileId && version && version === cfg.remoteVersion && fileId === cfg.fileId) return result;

  if (!fileId || !version) {
    const blobs = await syncBlobs(api, {});
    result.blobsUp = blobs.up;
    const created = await api.createSyncFile(encodeSyncFile(await buildSyncFile(blobs.manifest)));
    await setSyncConfig({ ...cfg, enabled: true, fileId: created.id, remoteVersion: created.version, lastSyncAt: nowISO() });
    return { ...result, uploaded: true, created: true };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = decodeSyncFile(await api.download(fileId));
    const { recs, issues } = await remoteRecords(remote);
    result.issues = issues;
    const localTombs = (await getMeta<Record<string, string>>(SYNC_TOMBSTONES_KEY)) ?? {};
    const plan = planMerge(localRecords(), recs, localTombs, remote.tombstones);

    const puts = plan.localPuts.map(([k, rec]) => ({ table: splitKey(k)[0], record: rec }));
    const dels = plan.localDels.map((k) => {
      const [table, id] = splitKey(k);
      return { table, id };
    });
    await applySyncChanges(puts, dels);
    result.received += puts.length;
    result.deleted += dels.length;
    await setMeta(SYNC_TOMBSTONES_KEY, mergeTombstones(await getMeta<Record<string, string>>(SYNC_TOMBSTONES_KEY), plan.tombstones));

    const blobs = await syncBlobs(api, remote.blobs);
    result.blobsUp += blobs.up;
    result.blobsDown += blobs.down;

    if (!plan.remoteChanged && !blobs.up) {
      await setSyncConfig({ ...cfg, enabled: true, fileId, remoteVersion: version ?? undefined, lastSyncAt: nowISO() });
      return result;
    }
    const current = await api.fileVersion(fileId);
    if (current !== version) {
      version = current;
      continue;
    }
    const written = await api.updateFile(fileId, encodeSyncFile(await buildSyncFile(blobs.manifest, remote)));
    await setSyncConfig({ ...cfg, enabled: true, fileId, remoteVersion: written.version, lastSyncAt: nowISO() });
    return { ...result, uploaded: true };
  }
  throw new UserError('Otro dispositivo está sincronizando al mismo tiempo. Intenta de nuevo en un momento.');
}

/** Descarga el archivo de Drive (para traer los datos a un dispositivo nuevo o reemplazar los de este). */
export async function downloadSyncFile(api: DriveApi): Promise<{ file: SyncFile; fileId: string } | null> {
  const found = await api.findSyncFile();
  if (!found) return null;
  return { file: decodeSyncFile(await api.download(found.id)), fileId: found.id };
}

/** Reemplaza lo que hay en Drive por los datos de este dispositivo (cuando Drive tiene otra cuenta). */
export async function overwriteRemote(api: DriveApi): Promise<void> {
  const cfg = (await getSyncConfig()) ?? { enabled: true, autoConnect: true };
  const found = await api.findSyncFile();
  const blobs = await syncBlobs(api, {});
  const data = encodeSyncFile(await buildSyncFile(blobs.manifest));
  const written = found ? await api.updateFile(found.id, data) : await api.createSyncFile(data);
  await setSyncConfig({ ...cfg, enabled: true, fileId: written.id ?? found?.id, remoteVersion: written.version, lastSyncAt: nowISO() });
}
