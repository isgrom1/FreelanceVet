/**
 * Sincronización cifrada con Google Drive (etapa 2, autorizada por Isaac el 19-12-2026).
 *
 * GOOGLE_CLIENT_ID es el "ID de cliente OAuth" (tipo aplicación web) del proyecto de Google Cloud de la app.
 * No es secreto: identifica a la app ante Google. Nunca agregar aquí el "secreto del cliente".
 * Mientras esté vacío, la sincronización no aparece en la app.
 */
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '';

/** Permiso mínimo: la app solo ve los archivos que ella misma crea en el Drive de la profesional. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function syncAvailable(): boolean {
  return GOOGLE_CLIENT_ID.length > 0;
}

/** Dirección a la que Google devuelve a la app después de autorizar (debe estar registrada en Google Cloud). */
export function redirectUri(): string {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}
