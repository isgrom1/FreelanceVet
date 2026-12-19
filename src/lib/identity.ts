/**
 * Identidad interna de esta instalación (se fija al compilar con VITE_APP_ID).
 * Da nombre a la base de datos, al cifrado, a los respaldos y a la sincronización.
 * DaniVet usa "vetcasa" y FreelanceVet "freelancevet": NO cambiarla en una instalación publicada,
 * porque dejaría ilegibles sus datos y respaldos.
 */
export const APP_ID: string = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : 'freelancevet';
