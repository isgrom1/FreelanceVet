import { APP_ID } from '@/lib/identity';
import { DEFAULT_APP_NAME } from '@/lib/platform';
/**
 * Cliente mínimo de la API de Google Drive (v3) con fetch. Solo usa el permiso drive.file: ve únicamente
 * la carpeta y los archivos que crea la app. Todo lo que sube ya va cifrado en el dispositivo.
 */
export interface RemoteFile {
  id: string;
  version: string;
}

export interface DriveApi {
  /** Archivo principal de sincronización, si existe. */
  findSyncFile(): Promise<RemoteFile | null>;
  /** Versión actual del archivo (cambia con cada escritura) o null si ya no existe. */
  fileVersion(id: string): Promise<string | null>;
  download(id: string): Promise<Uint8Array>;
  createSyncFile(data: Uint8Array): Promise<RemoteFile>;
  updateFile(id: string, data: Uint8Array): Promise<RemoteFile>;
  uploadBlob(blobId: string, data: Uint8Array): Promise<string>;
  /** Correo de la cuenta de Google (para no tener que elegir la cuenta cada vez). */
  accountEmail(): Promise<string | undefined>;
}

export class DriveAuthError extends Error {
  constructor() {
    super('El permiso de Google Drive venció. Vuelve a conectar.');
    this.name = 'DriveAuthError';
  }
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_NAME = `${DEFAULT_APP_NAME} (datos cifrados)`;
const SYNC_NAME = `${APP_ID}-sincronizacion.bin`;
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const BIN = 'application/octet-stream';

export function createDriveApi(getToken: () => string | null): DriveApi {
  let folderId: string | null = null;

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = getToken();
    if (!token) throw new DriveAuthError();
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
    } catch {
      throw new DriveError('Sin conexión con Google Drive.');
    }
    if (res.status === 401) throw new DriveAuthError();
    if (!res.ok && res.status !== 404) {
      const quota = res.status === 403 && /storageQuota|quota/i.test(await res.clone().text().catch(() => ''));
      throw new DriveError(quota ? 'Tu Google Drive no tiene espacio disponible.' : `Google Drive respondió con un error (${res.status}).`, res.status);
    }
    return res;
  }

  async function list(q: string): Promise<Array<{ id: string; version: string }>> {
    const res = await call(`${API}/files?${new URLSearchParams({ q, spaces: 'drive', fields: 'files(id,version)', orderBy: 'modifiedTime desc', pageSize: '10' })}`);
    const body = (await res.json()) as { files?: Array<{ id: string; version: string }> };
    return body.files ?? [];
  }

  async function ensureFolder(): Promise<string> {
    if (folderId) return folderId;
    const found = await list(`mimeType='${FOLDER_MIME}' and appProperties has { key='${APP_ID}' and value='folder' } and trashed=false`);
    if (found[0]) return (folderId = found[0].id);
    const res = await call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { [APP_ID]: 'folder' } }),
    });
    return (folderId = ((await res.json()) as { id: string }).id);
  }

  async function multipart(meta: Record<string, unknown>, data: Uint8Array): Promise<RemoteFile> {
    const boundary = `fv${Math.random().toString(36).slice(2)}`;
    const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${BIN}\r\n\r\n`;
    const body = new Blob([head, data as Uint8Array<ArrayBuffer>, `\r\n--${boundary}--`]);
    const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return (await res.json()) as RemoteFile;
  }

  return {
    async findSyncFile() {
      const found = await list(`appProperties has { key='${APP_ID}' and value='sync' } and trashed=false`);
      return found[0] ?? null;
    },
    async fileVersion(id) {
      const res = await call(`${API}/files/${encodeURIComponent(id)}?fields=version,trashed`);
      if (res.status === 404) return null;
      const body = (await res.json()) as { version: string; trashed?: boolean };
      return body.trashed ? null : body.version;
    },
    async download(id) {
      const res = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`);
      if (res.status === 404) throw new DriveError('El archivo de sincronización ya no está en Google Drive.', 404);
      return new Uint8Array(await res.arrayBuffer());
    },
    async createSyncFile(data) {
      const parent = await ensureFolder();
      return multipart({ name: SYNC_NAME, parents: [parent], mimeType: BIN, appProperties: { [APP_ID]: 'sync' } }, data);
    },
    async updateFile(id, data) {
      const res = await call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=id,version`, {
        method: 'PATCH',
        headers: { 'Content-Type': BIN },
        body: new Blob([data as Uint8Array<ArrayBuffer>]),
      });
      if (res.status === 404) throw new DriveError('El archivo de sincronización ya no está en Google Drive.', 404);
      return (await res.json()) as RemoteFile;
    },
    async uploadBlob(blobId, data) {
      const parent = await ensureFolder();
      return (await multipart({ name: `adjunto-${blobId}.bin`, parents: [parent], mimeType: BIN, appProperties: { [APP_ID]: 'blob' } }, data)).id;
    },
    async accountEmail() {
      try {
        const res = await call(`${API}/about?fields=user(emailAddress)`);
        return ((await res.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
      } catch {
        return undefined;
      }
    },
  };
}
