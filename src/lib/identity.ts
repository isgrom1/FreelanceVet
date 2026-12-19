/**
 * Identidad interna de esta instalación (se fija al compilar con VITE_APP_ID).
 * Da nombre a la base de datos, al cifrado, a los respaldos y a la sincronización.
 * DaniVet usa "vetcasa" y FreelanceVet "freelancevet": NO cambiarla en una instalación publicada,
 * porque dejaría ilegibles sus datos y respaldos.
 */
export const APP_ID: string = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : 'freelancevet';

/** Servicios externos autorizados para esta instalación (ver vite.config.ts). */
export const SERVICES: { maps: boolean; drive: boolean } =
  typeof __APP_SERVICES__ !== 'undefined' ? __APP_SERVICES__ : { maps: true, drive: true };

/** Instalación pensada para atención a domicilio (DaniVet): textos y valores iniciales como los de esa app. */
export const HOME_FIRST: boolean = APP_ID === 'vetcasa';
