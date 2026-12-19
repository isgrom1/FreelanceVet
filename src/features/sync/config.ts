import { SERVICES } from '@/lib/identity';
/**
 * Sincronización cifrada con Google Drive (etapa 2, autorizada por Isaac el 19-12-2026).
 *
 * GOOGLE_CLIENT_ID es el "ID de cliente OAuth" (tipo aplicación web) del proyecto de Google Cloud de la app.
 * No es secreto: identifica a la app ante Google. Nunca agregar aquí el "secreto del cliente".
 * Mientras esté vacío, la sincronización no aparece en la app.
 */
// Proyecto de Google Cloud «FreelanceVet» de Isaac (creado el 19-12-2026). Orígenes: https://isgrom1.github.io;
// redirección: https://isgrom1.github.io/FreelanceVet/. Mientras la app esté en modo de prueba, solo entran los
// correos agregados como usuarios de prueba (Google Auth Platform › Público).
export const GOOGLE_CLIENT_ID: string =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '531122037104-iovkeu2ji411f4cj2k31gu297l1qroen.apps.googleusercontent.com';

/** Permiso mínimo: la app solo ve los archivos que ella misma crea en el Drive de la profesional. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/**
 * Pendientes del correo (prueba autorizada por Isaac el 19-12-2026, primero con la cuenta de Pauli): solo lectura.
 * Los correos se leen y analizan en el dispositivo; no se guardan ni se envían a ningún otro servicio.
 */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export function mailAvailable(): boolean {
  return syncAvailable();
}

export function syncAvailable(): boolean {
  return SERVICES.drive && GOOGLE_CLIENT_ID.length > 0;
}

/** Dirección a la que Google devuelve a la app después de autorizar (debe estar registrada en Google Cloud). */
export function redirectUri(): string {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}
