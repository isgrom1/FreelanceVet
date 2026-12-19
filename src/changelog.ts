/**
 * Novedades visibles para quien usa la app (la más reciente primero).
 * En cada publicación con cambios visibles: sube la versión en package.json y agrega aquí una entrada
 * con frases cortas, en español y sin tecnicismos. La app las muestra una vez después de actualizarse.
 */
export interface Release {
  version: string;
  /** Fecha de publicación (AAAA-MM-DD). */
  date: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '0.5.0',
    date: '2026-12-19',
    items: [
      'Nuevo: Más › Mi forma de trabajar. Elige medicina general o tu especialidad, y si atiendes a domicilio, en clínicas o en ambas.',
      'Con «a domicilio», las citas llevan la dirección del tutor y el tiempo de traslado. Con «ambas», cada cita indica dónde es.',
      'Tu cuenta sigue igual que antes: en clínicas y con nefrología. Cambiarlo no borra ningún dato.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-19',
    items: [
      'Nuevo: sincronización con Google Drive. Mantiene los mismos datos en tu computador, iPad y teléfono. Actívala en Más › Sincronización con Google Drive.',
      'Todo se cifra en tu dispositivo antes de subir: en tu Drive queda una carpeta que nadie puede leer sin tu contraseña.',
      'En un dispositivo nuevo, elige «Restaurar desde un respaldo › Traer desde Google Drive» e ingresa tu contraseña.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-19',
    items: [
      'Cada clínica puede tener varios montos (por ejemplo: consulta, control, anestesia). Agrégalos en Clínicas › Editar › Pago.',
      'Al iniciar una consulta eliges qué monto corresponde; si no eliges, se usa el habitual.',
      'El cobro del mes suma cada atención con su monto, y en el detalle puedes cambiarlo aunque la consulta ya esté finalizada.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-19',
    items: [
      'Nefrología: en la ficha de cada paciente puedes registrar su etapa IRIS, con subetapa de proteinuria y de presión arterial. La etapa la defines tú: la app no la calcula.',
      'La ficha muestra junto a la etapa la última creatinina, SDMA, UPC y presión sistólica registradas.',
      'En Pacientes puedes filtrar por etapa IRIS y la ves junto al nombre.',
      'En los exámenes ahora puedes anotar la presión arterial (sistólica y diastólica) y ver su evolución.',
    ],
  },
  {
    version: '0.1.3',
    date: '2026-12-18',
    items: [
      'Las citas ahora son en una clínica: eliges la clínica (se propone la del paciente) en vez de una dirección, y ya no se piden traslado ni instrucciones para llegar.',
      'Entre dos citas en clínicas distintas, la app avisa si no te alcanza el tiempo para cambiar de clínica; en la misma clínica no pide margen.',
      'El estado "En camino" pasó a "En espera", y "visitas" pasó a "citas" en la agenda, el inicio y las fichas.',
      'Tu casa aparece como "Punto de partida" en la ruta del día.',
    ],
  },
  {
    version: '0.1.2',
    date: '2026-12-18',
    items: [
      'Se quitaron los textos de atención a domicilio: los servicios sugeridos ahora son Consulta, Consulta de especialidad y Control, sin recargo por traslado.',
      'En Más, la opción se llama "Agenda y recordatorios".',
      'En tu perfil, "Lugares de atención" reemplaza a la zona de domicilio y así aparece en tus documentos.',
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-18',
    items: ['Al abrir una ventana emergente y empezar a escribir de inmediato, el cursor ya no salta al primer campo.'],
  },
  {
    version: '0.1.0',
    date: '2026-12-18',
    items: [
      'Primera versión de FreelanceVet: fichas de pacientes, consultas, exámenes, vacunas y recetas, con los datos cifrados en este dispositivo.',
      'Clínicas: registra cada clínica donde atiendes, con dirección, ubicación en el mapa, horario y contacto. Cada paciente puede estar en una o más clínicas.',
      'Ruta del día: agrega las clínicas que visitarás y la app propone el orden más corto, respetando las horas comprometidas. Puedes cambiar el orden y abrir la ruta en Google Maps con el tráfico real.',
      'Cobro del mes por clínica: con el monto por atención, la app suma lo que corresponde cobrar con tu boleta, con la retención.',
    ],
  },
];


/** Compara versiones "1.2.3". Devuelve un número negativo, cero o positivo. Las versiones no numéricas valen 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const isVersion = (v: string) => /^\d+(\.\d+)*$/.test(v);

/** Versiones publicadas después de `seen` y hasta `current` (inclusive), de la más reciente a la más antigua. */
export function releasesSince(seen: string, current: string, list: Release[] = CHANGELOG): Release[] {
  if (!isVersion(seen) || !isVersion(current)) return [];
  return list.filter((r) => compareVersions(r.version, seen) > 0 && compareVersions(r.version, current) <= 0);
}
