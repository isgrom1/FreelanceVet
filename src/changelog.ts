import { APP_ID } from '@/lib/identity';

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
  /** Instalaciones donde se muestra (identidad interna: "freelancevet", "vetcasa"). Sin valor: en todas. */
  apps?: string[];
}

/** Todas las versiones de las dos instalaciones; `apps` indica dónde se muestra cada entrada (sin `apps`: en todas). */
const ALL_RELEASES: Release[] = [
  {
    apps: ['freelancevet'],
    version: '2.9.0',
    date: '2026-12-22',
    items: [
      'Estudios de imagen: mesa de trabajo con pendientes, prioritarios, atrasados y entregados hoy, filtros por estado y buscador por paciente, tutor, clínica o folio.',
      'Cada estudio tiene folio, prioridad (urgente, prioritario o normal), plazo de entrega y estado: solicitud, en proceso, entregado, rechazado o cancelado.',
      'En radiografías marcas las proyecciones (LLD, VD y otras).',
      'Eliges qué imágenes van en el PDF, y si agregas una adenda el PDF pasa a la versión siguiente.',
      'Antes de finalizar te avisa si falta tu firma o tus datos profesionales.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.8.0',
    date: '2026-12-20',
    items: [
      'Nuevo para odontología: odontograma de perro y gato con numeración Triadan; marcas los hallazgos y el estadio periodontal de cada pieza.',
      'Nuevo para comportamiento: diario de incidentes con intensidad y desencadenantes, incidentes por mes y los desencadenantes más frecuentes.',
      'Nuevo para exóticos: registro de manejo con temperatura, humedad, luz, alimentación y mudas, y su evolución.',
      'Actívalas en Más › Mi forma de trabajar.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.7.0',
    date: '2026-12-20',
    items: [
      'Nuevo para neurología: diario de crisis con duración, tipo y quién la vio, crisis por mes y días desde la última.',
      'Nuevo para oncología: medidas de cada lesión con su cambio en el tiempo, y ciclos de tratamiento con efectos adversos y el grado que eliges.',
      'Nuevo para traumatología y rehabilitación: goniometría por articulación y lado, y el puntaje de las escalas que apliques.',
      'Actívalas en Más › Mi forma de trabajar.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.6.0',
    date: '2026-12-20',
    items: [
      'Nuevo para oftalmología: examen por ojo (derecho e izquierdo) con Schirmer, presión y fluoresceína, y gráficos de evolución.',
      'Nuevo para endocrinología: curvas de glucosa en casa o en la clínica, con el valor más bajo, el más alto y la curva anterior al lado.',
      'Actívalas en Más › Mi forma de trabajar. Los gráficos de anestesia se ven más grandes en el teléfono.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.5.0',
    date: '2026-12-20',
    items: [
      'Nuevo para anestesia: actívalo en Más › Mi forma de trabajar › Anestesia.',
      'Ficha de anestesia desde el paciente: lista de chequeo, ASA, hitos con un toque (se guarda la hora) y fármacos con la dosis que escribes tú.',
      'Temporizador que avisa cuándo toca registrar los signos (cada 5 o 10 minutos), gráfico de monitoreo y pantalla siempre encendida.',
      'Ficha en PDF. Al finalizarla se suma al cobro del mes de la clínica con su propio monto.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.4.0',
    date: '2026-12-20',
    items: [
      'Nuevo para dermatología: actívalo en Más › Mi forma de trabajar › Dermatología.',
      'Controles con zonas del cuerpo: toca cada zona y marca sus lesiones y la intensidad.',
      'Picazón según el tutor (0 a 10) y el puntaje de las escalas que apliques, con gráficos de evolución.',
      'Fotos por zona: la app muestra la foto de la misma zona del control anterior al lado de la nueva.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.3.0',
    date: '2026-12-20',
    items: [
      'Nuevo para cardiología: actívalo en Más › Mi forma de trabajar › Cardiología.',
      'En la ficha: etapa ACVIM y objetivo de frecuencia respiratoria en reposo, que defines tú, y un contador para tocar en cada respiración.',
      'Registra las frecuencias que cuenta el tutor en casa: la app marca las que pasan tu objetivo y muestra su gráfico.',
      'Presión arterial con todas las lecturas: la app calcula el promedio (con o sin la primera) y grafica la evolución. También en Nefrología.',
      'Ecocardiografías con informe, medidas y comparación desde la ficha del paciente.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.2.0',
    date: '2026-12-19',
    items: [
      'Nuevo para imagenólogas e imagenólogos: actívalo en Más › Mi forma de trabajar › Imagenología.',
      'Estudios de imagen desde la ficha del paciente: informe por plantilla (ecografía abdominal, ecocardiografía, radiografías y ecografía ocular), frases frecuentes, medidas, imágenes y PDF.',
      'Compara con el estudio anterior y ve la evolución de cada medida. Un informe finalizado solo se corrige con una adenda.',
      'Los estudios informados entran en el cobro del mes de la clínica que los derivó.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.1.0',
    date: '2026-12-19',
    items: [
      'En prueba: Más › Pendientes del correo. La app revisa tu Gmail y te muestra plazos, citas, pagos y pedidos con sus fechas, sin instalar nada.',
      'Solo lee: no puede responder, borrar ni mover correos. Todo se analiza en tu dispositivo y no se guarda.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '2.0.0',
    date: '2026-12-19',
    items: [
      'Mejoras internas para que la app sirva también a colegas que atienden a domicilio. Tu cuenta y tus datos siguen igual.',
      'Al usar la barra de formato (subtítulo, negrita o viñeta) y seguir escribiendo de inmediato, el cursor ya no vuelve atrás.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '2.0.0',
    date: '2026-12-19',
    items: [
      'Nuevo: Más › Mi forma de trabajar. Si además atiendes en clínicas o tienes una especialidad, márcalo ahí. A domicilio todo sigue igual que antes.',
      'Si eliges «En clínicas» o «En ambas»: registras tus clínicas y el monto que te paga cada una (puede haber varios), y ves el cobro de cada mes.',
      'Con la especialidad Nefrología puedes registrar la etapa IRIS de cada paciente.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.4.2',
    date: '2026-12-18',
    items: ['Al usar la barra de formato (subtítulo, negrita o viñeta) y seguir escribiendo de inmediato, el cursor ya no vuelve atrás.'],
  },
  {
    apps: ['vetcasa'],
    version: '1.4.1',
    date: '2026-12-18',
    items: ['Al abrir una ventana emergente y empezar a escribir de inmediato, el cursor ya no salta al primer campo.'],
  },
  {
    apps: ['vetcasa'],
    version: '1.4.0',
    date: '2026-10-25',
    items: [
      'Indicaciones con formato: en «Cuidados domiciliarios» y «Recomendaciones al tutor» hay una barra para agregar subtítulos, negritas, viñetas y tablas (por ejemplo, la transición de alimento día por día). Así se ven en el PDF.',
      'Varios pacientes en las mismas indicaciones: al tocar «Indicaciones al tutor» puedes incluir a otros pacientes del mismo tutor. El PDF los muestra en una tabla con el peso de cada uno.',
      'El PDF de indicaciones ahora muestra el peso del paciente.',
      'Lo mismo en Documentos › Indicaciones posteriores a la atención: barra de formato y opción «También para».',
      'Al escribir en una ventana emergente durante la consulta (por ejemplo, la calculadora de dosis o una tabla), el cursor ya no salta al primer campo cuando la consulta se guarda sola.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.3.0',
    date: '2026-10-21',
    items: [
      'Nuevo y opcional: lectura de informes con IA. En «Valores del examen» toca «Leer foto o PDF con IA», elige la foto o el PDF del informe y Claude transcribe los resultados para que los revises antes de agregarlos.',
      'Viene desactivada. Se activa en Más › Lectura de informes con IA con tu propia clave de Claude, que se guarda cifrada en este teléfono.',
      'Solo se envía la foto o el PDF que elijas, y únicamente cuando tocas «Leer con IA».',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.2.1',
    date: '2026-10-18',
    items: [
      'Valores de exámenes: al pegar el texto de un informe (copiado de una foto o PDF en el iPhone) ahora se toman también la unidad y el rango de referencia de cada línea, y se reconocen nombres como «ALT (GPT)».',
      'Las líneas del informe que no se reconocen se muestran aparte, en vez de quedar como nota del valor anterior.',
      'En «Dictar o pegar» se explica cómo copiar el texto de una foto o PDF del informe.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.2.0',
    date: '2026-10-18',
    items: [
      'Dictado de la consulta: toca «Dictar la consulta» y habla con el micrófono del teclado. La app ubica cada dato en la ficha (motivo, examen físico, diagnóstico, tratamiento y control); tú eliges qué agregar y lo dictado queda marcado para revisar.',
      'Aviso de datos importantes sin registrar (peso, temperatura, mucosas, diagnóstico y otros) mientras completas la consulta y al finalizarla.',
      'Valores de exámenes: ingresa los valores del informe (hemograma, bioquímica, electrolitos, orina y endocrino), escribiéndolos o dictándolos, con el rango que informa el laboratorio.',
      'En la ficha del paciente, Exámenes › Evolución de valores: tabla para comparar exámenes, filtros y un gráfico de cada valor.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.1.0',
    date: '2026-10-11',
    items: [
      'La app se actualiza sola: al abrirla (o cuando se bloquea) instala la versión nueva sin que pierdas nada.',
      'Nuevo: Más › Sugerir un cambio o reportar un problema, para enviarlo por WhatsApp o correo.',
      'En Más › Acerca de la app puedes buscar actualizaciones y ver las novedades de cada versión.',
    ],
  },
  {
    apps: ['vetcasa'],
    version: '1.0.0',
    date: '2026-10-11',
    items: ['Primera versión publicada.'],
  },
  {
    apps: ['freelancevet'],
    version: '0.5.0',
    date: '2026-12-19',
    items: [
      'Nuevo: Más › Mi forma de trabajar. Elige medicina general o tu especialidad, y si atiendes a domicilio, en clínicas o en ambas.',
      'Con «a domicilio», las citas llevan la dirección del tutor y el tiempo de traslado. Con «ambas», cada cita indica dónde es.',
      'Tu cuenta sigue igual que antes: en clínicas y con nefrología. Cambiarlo no borra ningún dato.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '0.4.0',
    date: '2026-12-19',
    items: [
      'Nuevo: sincronización con Google Drive. Mantiene los mismos datos en tu computador, iPad y teléfono. Actívala en Más › Sincronización con Google Drive.',
      'Todo se cifra en tu dispositivo antes de subir: en tu Drive queda una carpeta que nadie puede leer sin tu contraseña.',
      'En un dispositivo nuevo, elige «Restaurar desde un respaldo › Traer desde Google Drive» e ingresa tu contraseña.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '0.3.0',
    date: '2026-12-19',
    items: [
      'Cada clínica puede tener varios montos (por ejemplo: consulta, control, anestesia). Agrégalos en Clínicas › Editar › Pago.',
      'Al iniciar una consulta eliges qué monto corresponde; si no eliges, se usa el habitual.',
      'El cobro del mes suma cada atención con su monto, y en el detalle puedes cambiarlo aunque la consulta ya esté finalizada.',
    ],
  },
  {
    apps: ['freelancevet'],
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
    apps: ['freelancevet'],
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
    apps: ['freelancevet'],
    version: '0.1.2',
    date: '2026-12-18',
    items: [
      'Se quitaron los textos de atención a domicilio: los servicios sugeridos ahora son Consulta, Consulta de especialidad y Control, sin recargo por traslado.',
      'En Más, la opción se llama "Agenda y recordatorios".',
      'En tu perfil, "Lugares de atención" reemplaza a la zona de domicilio y así aparece en tus documentos.',
    ],
  },
  {
    apps: ['freelancevet'],
    version: '0.1.1',
    date: '2026-12-18',
    items: ['Al abrir una ventana emergente y empezar a escribir de inmediato, el cursor ya no salta al primer campo.'],
  },
  {
    apps: ['freelancevet'],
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

/** Novedades de esta instalación (la más reciente primero). */
export const CHANGELOG: Release[] = ALL_RELEASES.filter((r) => !r.apps || r.apps.includes(APP_ID));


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
