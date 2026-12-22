import { z } from 'zod';

/**
 * Modelo de datos de la app.
 *
 * Convenciones:
 * - `id`: UUID v4 estable. Las referencias entre entidades se guardan como `<entidad>Id`.
 * - Fechas sin hora: 'AAAA-MM-DD' (hora local). Instantes: ISO 8601 UTC.
 * - Unidades explícitas en el nombre del campo: `weightKg` (kg), `temperatureC` (°C), `heartRateBpm` (lpm),
 *   `respRateRpm` (rpm), `crtSec` (segundos), `*CLP` (pesos chilenos, enteros), `durationMin` (minutos).
 * - Los campos clínicos no registrados quedan vacíos o como 'not_evaluated'; nunca se completan con valores normales.
 */

z.config(z.locales.es());

export const isoDate = z.iso.date({ error: 'Fecha inválida' });
export const isoDateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)), { error: 'Fecha y hora inválida' });
const text = z.string().max(20000).optional();
const short = z.string().max(500).optional();
const ref = z.string().min(1);
const optRef = z.string().min(1).optional();
const clp = z.number().int({ error: 'El monto debe ser un número entero de pesos' }).min(0);
const positive = z.number().positive();

const base = {
  id: z.string().min(1),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  rev: z.number().int().min(1),
  /** Datos de demostración claramente identificados y eliminables. */
  demo: z.boolean().optional(),
};

/** Origen de un dato: distingue lo registrado por la profesional, lo informado por el tutor, lo calculado, etc. */
export const provenance = z.enum(['professional', 'owner', 'document', 'calculated', 'copied', 'template', 'dictated']);
export type Provenance = z.infer<typeof provenance>;

export const findingStatus = z.enum(['not_evaluated', 'normal', 'abnormal']);
export type FindingStatus = z.infer<typeof findingStatus>;

const finding = z.object({ status: findingStatus, notes: short });
export type Finding = z.infer<typeof finding>;

// ---------------------------------------------------------------------------
// Perfil profesional y configuración
// ---------------------------------------------------------------------------
export const profileSchema = z.object({
  ...base,
  fullName: z.string().max(200),
  title: z.string().max(200),
  rut: short,
  licenseNumber: short,
  phone: short,
  email: short,
  address: short,
  comuna: short,
  city: short,
  serviceArea: short,
  logoAttachmentId: optRef,
  signatureAttachmentId: optRef,
  documentFooter: text,
  appName: z.string().min(1).max(60),
  paperSize: z.enum(['letter', 'a4']),
});
export type Profile = z.infer<typeof profileSchema>;

/**
 * Forma de trabajar de la profesional: decide qué módulos muestra la app.
 * Si falta, se usa el perfil por defecto de la instalación (ver src/features/profile/profile.ts).
 */
export const workProfileSchema = z.object({
  /** Medicina general o especialidad (respuesta principal del perfil). */
  kind: z.enum(['general', 'specialist']).optional(),
  /** Atiende a domicilio (dirección del tutor y traslados en la cita). */
  homeVisits: z.boolean(),
  /** Atiende en clínicas (clínicas, montos y cobro mensual). */
  clinics: z.boolean(),
  /** Módulos de especialidad activos, p. ej. "nephrology" (etapa IRIS). */
  specialties: z.array(z.string().min(1).max(40)).max(20),
});
export type WorkProfile = z.infer<typeof workProfileSchema>;

const namedOption = z.object({ id: ref, name: z.string().min(1).max(120), active: z.boolean() });
export type NamedOption = z.infer<typeof namedOption>;

export const settingsSchema = z.object({
  ...base,
  dashboard: z.object({ order: z.array(z.string()), hidden: z.array(z.string()) }),
  agenda: z.object({
    defaultDurationMin: z.number().int().min(5).max(600),
    defaultTravelMin: z.number().int().min(0).max(300),
    dayStart: z.string().regex(/^\d{2}:\d{2}$/),
    dayEnd: z.string().regex(/^\d{2}:\d{2}$/),
    weekStartsOn: z.number().int().min(0).max(6),
  }),
  reminders: z.object({
    vaccineDaysAhead: z.number().int().min(0).max(365),
    dewormingDaysAhead: z.number().int().min(0).max(365),
    controlDaysAhead: z.number().int().min(0).max(365),
    overdueWindowDays: z.number().int().min(0).max(3650),
  }),
  security: z.object({ autoLockMinutes: z.number().int().min(1).max(720) }),
  paymentMethods: z.array(namedOption),
  kmRateCLP: z.number().int().min(0).optional(),
  calendar: z.object({ includePatientName: z.boolean(), includeAddress: z.boolean() }),
  backup: z.object({ reminderDays: z.number().int().min(1).max(90) }),
  profile: workProfileSchema.optional(),
  /** Punto de partida habitual para planificar el día (domicilio de la profesional). */
  home: z
    .object({ street: z.string().max(300), comuna: short, city: short, lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() })
    .optional(),
  /** Parámetros para estimar trayectos sin servicios externos. */
  routing: z
    .object({ avgSpeedKmh: z.number().min(5).max(120), roadFactor: z.number().min(1).max(3), returnHome: z.boolean() })
    .optional(),
  /**
   * Rangos de referencia de exámenes que la profesional copió de un informe y pidió recordar,
   * por especie, laboratorio y analito (clave "especie|laboratorio|analito"). La app no trae rangos propios.
   */
  /** Imagenología: frases frecuentes que la profesional guardó, por sección (clave de la sección). */
  imagingPhrases: z.record(z.string().max(60), z.array(z.string().max(2000)).max(60)).optional(),
  labRanges: z
    .record(z.string().max(300), z.object({ low: z.number().optional(), high: z.number().optional(), unit: z.string().max(40).optional() }))
    .optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const speciesSchema = z.object({
  ...base,
  name: z.string().min(1).max(80),
  active: z.boolean(),
  /** Campos adicionales propios de la especie (p. ej. talla en perros, acceso al exterior en gatos). */
  extraFields: z.array(
    z.object({
      key: z.string().min(1).max(40),
      label: z.string().min(1).max(80),
      type: z.enum(['text', 'select', 'boolean']),
      options: z.array(z.string().max(60)).optional(),
    }),
  ),
  /** Rangos de referencia configurados por la profesional. Vacíos por defecto: la app no inventa valores. */
  refRanges: z.object({
    temperatureC: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
    heartRateBpm: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
    respRateRpm: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
  }),
  bcsScale: z.union([z.literal(5), z.literal(9)]),
  notes: text,
  builtin: z.enum(['dog', 'cat']).optional(),
});
export type Species = z.infer<typeof speciesSchema>;

export const chargeCategory = z.enum(['fee', 'medication', 'supply', 'travel', 'other']);
export type ChargeCategory = z.infer<typeof chargeCategory>;

export const serviceSchema = z.object({
  ...base,
  name: z.string().min(1).max(150),
  category: chargeCategory,
  priceCLP: clp,
  durationMin: z.number().int().min(0).max(1440).optional(),
  description: text,
  active: z.boolean(),
});
export type Service = z.infer<typeof serviceSchema>;

export const doseUnits = ['mg', 'µg', 'g', 'mL', 'UI', 'comprimido', 'cápsula', 'gota', 'pipeta', 'dosis', 'unidad'] as const;
export const concentrationUnits = ['mg/mL', 'µg/mL', 'g/mL', 'UI/mL', 'mg/comprimido', 'µg/comprimido', 'mg/cápsula', '%'] as const;

export const medicationRefSchema = z.object({
  ...base,
  name: z.string().min(1).max(150),
  activeIngredient: short,
  concentrationValue: positive.optional(),
  concentrationUnit: z.enum(concentrationUnits).optional(),
  presentation: short,
  route: short,
  notes: text,
  antimicrobial: z.boolean(),
  controlled: z.boolean(),
  active: z.boolean(),
});
export type MedicationRef = z.infer<typeof medicationRefSchema>;

export const protocolSchema = z.object({
  ...base,
  kind: z.enum(['vaccine', 'deworming_internal', 'deworming_external']),
  name: z.string().min(1).max(150),
  speciesId: optRef,
  /** Intervalo definido por la profesional para sugerir la próxima fecha (editable en cada registro). */
  intervalDays: z.number().int().min(1).max(3650).optional(),
  notes: text,
  active: z.boolean(),
});
export type Protocol = z.infer<typeof protocolSchema>;

export const templateKind = z.enum(['consultation', 'phrase', 'consent', 'refusal', 'indications', 'referral', 'exam_order']);
export type TemplateKind = z.infer<typeof templateKind>;

export const templateSchema = z.object({
  ...base,
  kind: templateKind,
  name: z.string().min(1).max(150),
  /** Para 'consultation': textos por campo permitido. Para el resto: `body`. */
  fields: z.record(z.string(), z.string().max(20000)),
  active: z.boolean(),
});
export type Template = z.infer<typeof templateSchema>;

// ---------------------------------------------------------------------------
// Tutores y pacientes
// ---------------------------------------------------------------------------
export const addressSchema = z.object({
  id: ref,
  label: short,
  street: z.string().max(300),
  comuna: short,
  city: short,
  region: short,
  directions: text,
  primary: z.boolean(),
});
export type Address = z.infer<typeof addressSchema>;

const contactPerson = z.object({ name: short, phone: short, relation: short });

export const tutorSchema = z.object({
  ...base,
  fullName: z.string().trim().min(2, { error: 'Ingresa el nombre del tutor' }).max(200),
  rut: short,
  phone: short,
  phoneAlt: short,
  email: short,
  contactPreference: z.enum(['call', 'whatsapp', 'email', 'sms']).optional(),
  addresses: z.array(addressSchema),
  altContact: contactPerson.optional(),
  decisionMaker: contactPerson.optional(),
  notes: text,
  mergedIntoId: optRef,
  anonymizedAt: isoDateTime.optional(),
});
export type Tutor = z.infer<typeof tutorSchema>;

const sourced = {
  source: provenance,
  confirmed: z.boolean(),
};

export const allergySchema = z.object({
  id: ref,
  substance: z.string().min(1).max(200),
  reaction: short,
  severity: z.enum(['mild', 'moderate', 'severe', 'unknown']),
  notedAt: isoDate.optional(),
  ...sourced,
});
export type Allergy = z.infer<typeof allergySchema>;

export const conditionSchema = z.object({
  id: ref,
  name: z.string().min(1).max(200),
  chronic: z.boolean(),
  status: z.enum(['active', 'controlled', 'resolved']),
  since: short,
  notes: short,
  ...sourced,
});
export type Condition = z.infer<typeof conditionSchema>;

export const currentMedSchema = z.object({
  id: ref,
  name: z.string().min(1).max(200),
  dose: short,
  frequency: short,
  since: short,
  notes: short,
  ...sourced,
});
export type CurrentMed = z.infer<typeof currentMedSchema>;

export const alertSchema = z.object({
  id: ref,
  text: z.string().min(1).max(500),
  level: z.enum(['critical', 'warning', 'info']),
  pendingConfirmation: z.boolean(),
  createdAt: isoDateTime,
});
export type PatientAlert = z.infer<typeof alertSchema>;

export const patientSchema = z.object({
  ...base,
  name: z.string().trim().min(1, { error: 'Ingresa el nombre del paciente' }).max(120),
  speciesId: ref,
  breed: short,
  sex: z.enum(['male', 'female', 'unknown']),
  birthDate: isoDate.optional(),
  birthDateEstimated: z.boolean(),
  reproductiveStatus: z.enum(['intact', 'neutered', 'unknown']),
  color: short,
  markings: short,
  microchip: short,
  photoAttachmentId: optRef,
  tutors: z
    .array(z.object({ tutorId: ref, role: z.enum(['primary', 'secondary']) }))
    .min(1, { error: 'El paciente debe tener al menos un tutor' }),
  status: z.enum(['active', 'inactive', 'deceased']),
  deceasedDate: isoDate.optional(),
  background: z.object({
    previousDiseases: text,
    surgeries: text,
    vaccinationHistory: text,
    dewormingInternal: text,
    dewormingExternal: text,
    diet: text,
    habitat: text,
    lifestyle: text,
    behavior: text,
    familyEpidemiological: text,
    other: text,
  }),
  allergies: z.array(allergySchema),
  adverseReactions: z.array(allergySchema),
  conditions: z.array(conditionSchema),
  currentMedications: z.array(currentMedSchema),
  alerts: z.array(alertSchema),
  extra: z.record(z.string(), z.union([z.string(), z.boolean()])),
  notes: text,
  /** Clínicas donde se atiende el paciente (puede ser más de una). */
  clinicIds: z.array(ref).optional(),
});
export type Patient = z.infer<typeof patientSchema>;

export const weightSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  weightKg: z.number().positive({ error: 'El peso debe ser mayor que 0' }).max(2000),
  source: z.enum(['consultation', 'manual', 'owner']),
  consultationId: optRef,
  notes: short,
});
export type Weight = z.infer<typeof weightSchema>;

// ---------------------------------------------------------------------------
// Clínicas (lugares de atención) y visitas
// ---------------------------------------------------------------------------
export const weekdayHours = z.object({
  /** 0 = domingo … 6 = sábado. */
  day: z.number().int().min(0).max(6),
  open: z.string().regex(/^\d{2}:\d{2}$/),
  close: z.string().regex(/^\d{2}:\d{2}$/),
});
export type WeekdayHours = z.infer<typeof weekdayHours>;

export const clinicRate = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, { error: 'Ingresa el nombre del monto' }).max(120),
  amountCLP: z.number().int().min(0),
});
export type ClinicRate = z.infer<typeof clinicRate>;

export const clinicSchema = z.object({
  ...base,
  name: z.string().trim().min(1, { error: 'Ingresa el nombre de la clínica' }).max(200),
  street: z.string().max(300),
  comuna: short,
  city: short,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  phone: short,
  email: short,
  contactName: short,
  hours: z.array(weekdayHours),
  hoursNotes: short,
  /** Color para distinguirla en listas y en el mapa. */
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  /** Monto bruto que la clínica paga por cada atención (boleta de honorarios). Con varios montos, es el primero. */
  feePerConsultationCLP: z.number().int().min(0).optional(),
  /** Montos distintos según el tipo de atención (p. ej., consulta, control, anestesia). El primero es el habitual. */
  rates: z.array(clinicRate).optional(),
  active: z.boolean(),
  notes: text,
});
export type Clinic = z.infer<typeof clinicSchema>;

export const clinicVisitSchema = z.object({
  ...base,
  clinicId: ref,
  date: isoDate,
  /** Hora comprometida de llegada (HH:MM), si la hay. */
  start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  durationMin: z.number().int().min(5).max(1440),
  /** Orden manual dentro del día; si falta, se usa el sugerido. */
  order: z.number().int().min(0).optional(),
  status: z.enum(['planned', 'done', 'cancelled']),
  notes: short,
});
export type ClinicVisit = z.infer<typeof clinicVisitSchema>;

/**
 * Etapa IRIS de enfermedad renal crónica, tal como la registra la profesional.
 * La app no la calcula ni la sugiere: solo guarda lo que ella decide, con su fecha.
 */
export const renalStageSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  /** Subetapa por proteinuria: no proteinúrico, límite, proteinúrico. */
  proteinuria: z.enum(['np', 'bp', 'p']).optional(),
  /** Subetapa por presión arterial sistólica. */
  pressure: z.enum(['nt', 'pht', 'ht', 'sht']).optional(),
  notes: text,
});
export type RenalStage = z.infer<typeof renalStageSchema>;

/**
 * Cardiología: evaluación que registra la profesional. La etapa ACVIM la elige ella (la app no la calcula) y el objetivo
 * de frecuencia respiratoria en reposo lo fija ella para ese paciente.
 */
export const acvimStage = z.enum(['A', 'B1', 'B2', 'C', 'D']);
export type AcvimStage = z.infer<typeof acvimStage>;
export const cardioStageSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  stage: acvimStage.optional(),
  /** Enfermedad a la que corresponde la etapa (texto de ella: «Degeneración mixomatosa mitral», «Cardiomiopatía hipertrófica»…). */
  disease: short,
  /** Objetivo de frecuencia respiratoria en reposo (respiraciones por minuto) que ella fija. */
  respRateTarget: z.number().int().min(5).max(120).optional(),
  notes: text,
});
export type CardioStage = z.infer<typeof cardioStageSchema>;

/** Presión arterial: lecturas sistólicas tal como se tomaron y el promedio que resulta (sin clasificar). */
export const bloodPressureSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  /** Lecturas sistólicas en mmHg, en el orden en que se tomaron. */
  readings: z.array(z.number().min(20).max(400)).min(1).max(15),
  /** Si se descartó la primera lectura al promediar. */
  discardFirst: z.boolean().optional(),
  /** Promedio de las lecturas usadas (mmHg, redondeado). */
  systolic: z.number().min(20).max(400),
  diastolic: z.number().min(10).max(300).optional(),
  method: z.enum(['doppler', 'oscillometric', 'hdo', 'other']).optional(),
  /** Extremidad o cola, posición, manguito, estado del paciente. */
  site: short,
  cuff: short,
  notes: text,
});
export type BloodPressure = z.infer<typeof bloodPressureSchema>;

/** Frecuencia respiratoria en reposo o durmiendo, contada en la clínica o informada por el tutor. */
export const respRateSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  rate: z.number().int().min(1).max(200),
  source: z.enum(['tutor', 'clinic']),
  notes: short,
});
export type RespRate = z.infer<typeof respRateSchema>;

/**
 * Dermatología: control con las zonas afectadas (lesiones e intensidad que marca la profesional), la picazón que informa el
 * tutor (0 a 10) y el puntaje de las escalas que ella aplique (solo nombre y puntaje: el texto de las escalas no se incluye).
 */
export const dermExamSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  zones: z
    .array(
      z.object({
        zone: z.string().min(1).max(60),
        grade: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        lesions: z.array(z.string().min(1).max(60)).max(20),
        note: short,
      }),
    )
    .max(60),
  pruritus: z.number().int().min(0).max(10).optional(),
  scales: z.array(z.object({ name: z.string().trim().min(1).max(80), score: z.number().min(0).max(10000) })).max(10),
  notes: text,
});
export type DermExam = z.infer<typeof dermExamSchema>;

/**
 * Anestesia: ficha del procedimiento. El ASA lo elige la profesional y las dosis las escribe ella (la app no calcula
 * dosis). Los parámetros se registran a mano con la hora. Al finalizarla queda bloqueada: solo se agregan adendas (o se
 * ajusta el monto de la clínica). Las horas son «HH:MM» del día del procedimiento.
 */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Hora inválida' });
const optNum = (min: number, max: number) => z.number().min(min).max(max).optional();
export const anesthesiaEventKind = z.enum(['induction', 'intubation', 'surgery_start', 'surgery_end', 'extubation', 'other']);
export const anesthesiaRecordSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  clinicId: optRef,
  clinicRateId: optRef,
  procedure: short,
  surgeon: short,
  asa: z.enum(['1', '2', '3', '4', '5']).optional(),
  emergency: z.boolean().optional(),
  weightKg: optNum(0.01, 200),
  /** Claves de la lista de chequeo marcadas. */
  checklist: z.array(z.string().max(60)).max(40),
  drugs: z.array(z.object({ id: z.string().min(1), time: hhmm, name: z.string().trim().min(1).max(120), dose: short, route: short })).max(200),
  vitals: z
    .array(
      z.object({
        id: z.string().min(1),
        time: hhmm,
        hr: optNum(0, 400),
        rr: optNum(0, 200),
        spo2: optNum(0, 100),
        etco2: optNum(0, 200),
        sys: optNum(0, 400),
        map: optNum(0, 400),
        dia: optNum(0, 400),
        temp: optNum(20, 45),
        agentPct: optNum(0, 10),
        note: short,
      }),
    )
    .max(400),
  events: z.array(z.object({ id: z.string().min(1), time: hhmm, kind: anesthesiaEventKind, text: short })).max(200),
  /** Minutos entre registros que pide el temporizador. */
  intervalMin: z.union([z.literal(5), z.literal(10)]).optional(),
  recovery: text,
  notes: text,
  status: z.enum(['open', 'final']),
  finalizedAt: isoDateTime.optional(),
  addenda: z.array(z.object({ at: isoDateTime, text: z.string().min(1).max(20000) })).optional(),
});
export type AnesthesiaRecord = z.infer<typeof anesthesiaRecordSchema>;
export type AnesthesiaVital = AnesthesiaRecord['vitals'][number];

/** Oftalmología: examen por ojo (derecho / izquierdo) con lo que mide la profesional. Sin valores por defecto. */
const eyeSide = z.object({
  /** Test de Schirmer (mm/min). */
  stt: z.number().min(0).max(60).optional(),
  /** Presión intraocular (mmHg). */
  iop: z.number().min(0).max(100).optional(),
  fluorescein: z.enum(['negative', 'positive']).optional(),
  notes: short,
});
export const eyeExamSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  od: eyeSide,
  oi: eyeSide,
  /** Tonómetro usado (texto de ella). */
  tonometer: short,
  notes: text,
});
export type EyeExam = z.infer<typeof eyeExamSchema>;

/** Endocrinología: curva de glucosa (en casa o en la clínica) con los valores que ingresa la profesional. */
export const glucoseCurveSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  setting: z.enum(['home', 'clinic']),
  /** Cómo se midió: glucómetro, sensor continuo, laboratorio (texto de ella). */
  device: short,
  points: z.array(z.object({ time: hhmm, value: z.number().min(0).max(2000) })).min(1).max(300),
  /** Insulina y dosis tal como las indica ella (la app no sugiere dosis). */
  insulin: short,
  notes: text,
});
export type GlucoseCurve = z.infer<typeof glucoseCurveSchema>;

/** Escala aplicada por la profesional: solo nombre y puntaje (el texto de las escalas publicadas no se incluye). */
const scaleScore = z.object({ name: z.string().trim().min(1).max(80), score: z.number().min(0).max(10000) });

/** Neurología: crisis registrada (por el tutor o en la clínica). El tipo lo indica ella. */
export const seizureSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  time: hhmm.optional(),
  durationSec: z.number().int().min(1).max(86400).optional(),
  kind: z.enum(['generalized', 'focal', 'focal_to_generalized', 'unknown']).optional(),
  /** Crisis en el mismo día (para registrar un grupo de crisis). */
  count: z.number().int().min(1).max(100).optional(),
  source: z.enum(['tutor', 'clinic']),
  notes: text,
});
export type Seizure = z.infer<typeof seizureSchema>;

/** Oncología: medida de una lesión (hasta 3 diámetros en mm). La respuesta no se clasifica: solo se calcula el cambio. */
export const tumorMeasureSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  lesion: z.string().trim().min(1).max(120),
  dims: z.array(z.number().min(0).max(2000)).min(1).max(3),
  method: short,
  notes: short,
});
export type TumorMeasure = z.infer<typeof tumorMeasureSchema>;

/** Oncología: sesión o ciclo de tratamiento, con los efectos adversos y el grado que elige ella. */
export const oncoCycleSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  protocol: z.string().trim().min(1).max(160),
  cycle: z.number().int().min(1).max(200).optional(),
  /** Fármacos y dosis tal como los escribe ella. */
  treatment: text,
  adverse: z.array(z.object({ effect: z.string().trim().min(1).max(120), grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]) })).max(30),
  notes: text,
});
export type OncoCycle = z.infer<typeof oncoCycleSchema>;

/** Traumatología y rehabilitación: goniometría por articulación y escalas aplicadas. */
export const orthoExamSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  joints: z.array(z.object({ joint: z.string().min(1).max(60), side: z.enum(['L', 'R']), flexion: z.number().min(0).max(360).optional(), extension: z.number().min(0).max(360).optional() })).max(40),
  scales: z.array(scaleScore).max(10),
  notes: text,
});
export type OrthoExam = z.infer<typeof orthoExamSchema>;

/** Odontología: odontograma (numeración Triadan) con hallazgos por pieza que marca la profesional. */
export const dentalChartSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  dentition: z.enum(['dog', 'cat']),
  teeth: z
    .array(
      z.object({
        tooth: z.number().int().min(101).max(411),
        findings: z.array(z.string().min(1).max(40)).max(20),
        /** Estadio de enfermedad periodontal (0 a 4) que elige ella. */
        perio: z.number().int().min(0).max(4).optional(),
        note: short,
      }),
    )
    .max(60),
  notes: text,
});
export type DentalChart = z.infer<typeof dentalChartSchema>;

/** Comportamiento: incidente con su contexto y desencadenantes. */
export const behaviorIncidentSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  time: hhmm.optional(),
  kind: z.string().trim().min(1).max(60),
  intensity: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  triggers: z.array(z.string().trim().min(1).max(60)).max(20),
  source: z.enum(['tutor', 'clinic']),
  notes: text,
});
export type BehaviorIncident = z.infer<typeof behaviorIncidentSchema>;

/** Exóticos: registro de manejo (ambiente, alimentación, mudas) que anota la profesional. */
export const husbandryLogSchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  tempMinC: z.number().min(-10).max(60).optional(),
  tempMaxC: z.number().min(-10).max(60).optional(),
  humidityPct: z.number().min(0).max(100).optional(),
  lighting: short,
  diet: short,
  shedding: z.enum(['none', 'complete', 'incomplete']).optional(),
  notes: text,
});
export type HusbandryLog = z.infer<typeof husbandryLogSchema>;

/**
 * Imagenología: estudio de imagen con su informe. Las medidas las ingresa la profesional (la app no trae valores
 * normales). Al finalizarlo queda bloqueado: solo se agregan adendas (o se ajusta el monto de la clínica).
 */
export const imagingModality = z.enum(['abdominal_us', 'echo', 'thoracic_rx', 'abdominal_rx', 'skeletal_rx', 'ocular_us', 'other']);
export type ImagingModality = z.infer<typeof imagingModality>;

export const imagingStudySchema = z.object({
  ...base,
  patientId: ref,
  date: isoDate,
  modality: imagingModality,
  /** Nombre propio del estudio (obligatorio en «Otro»; opcional en el resto). */
  title: short,
  /** Clínica que derivó y monto que corresponde cobrarle por el estudio. */
  clinicId: optRef,
  clinicRateId: z.string().max(60).optional(),
  referringVet: short,
  reason: text,
  /** Contención o sedación, tal como la describe la profesional. */
  restraint: short,
  /** Hallazgos por sección (órgano o región) de la plantilla, más las que ella agregue. */
  sections: z.array(z.object({ key: z.string().min(1).max(60), title: z.string().min(1).max(120), findings: text })),
  measurements: z.array(
    z.object({
      key: z.string().min(1).max(80),
      label: z.string().min(1).max(120),
      unit: z.string().max(20),
      value: z.number().finite(),
    }),
  ),
  conclusion: text,
  recommendations: text,
  status: z.enum(['draft', 'final']),
  finalizedAt: isoDateTime.optional(),
  /** Adendas posteriores a la finalización, en orden. */
  addenda: z.array(z.object({ at: isoDateTime, text: z.string().min(1).max(20000) })).optional(),
  /** Folio correlativo del estudio (los creados antes de 2.9.0 no tienen). */
  folio: z.number().int().min(1).max(999999).optional(),
  /** Prioridad que indica la clínica o ella; sin valor: normal. */
  priority: z.enum(['urgent', 'priority', 'normal']).optional(),
  /** Plazo de entrega comprometido. */
  dueDate: isoDate.optional(),
  /** Etapa de un estudio sin finalizar; sin valor: en proceso. Finalizado = entregado. */
  stage: z.enum(['requested', 'in_progress', 'rejected', 'cancelled']).optional(),
  stageNote: short,
  /** Proyecciones radiográficas (LLD, VD…). */
  projections: z.array(z.string().trim().min(1).max(20)).max(20).optional(),
  /** Imágenes que no van en el PDF (las nuevas van por defecto). */
  pdfExclude: z.array(z.string().max(60)).max(200).optional(),
});
export type ImagingStudy = z.infer<typeof imagingStudySchema>;

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------
export const appointmentStatus = z.enum(['pending', 'confirmed', 'en_route', 'in_progress', 'completed', 'cancelled']);
export type AppointmentStatus = z.infer<typeof appointmentStatus>;

export const visitType = z.enum([
  'consultation',
  'control',
  'vaccination',
  'deworming',
  'sampling',
  'procedure',
  'emergency',
  'other',
]);
export type VisitType = z.infer<typeof visitType>;

export const appointmentSchema = z.object({
  ...base,
  tutorId: ref,
  patientIds: z.array(ref).min(1, { error: 'Selecciona al menos un paciente' }),
  start: isoDateTime,
  durationMin: z.number().int().min(5).max(1440),
  travelMin: z.number().int().min(0).max(600).optional(),
  address: z.object({ street: z.string().max(300), comuna: short, city: short, directions: text }),
  addressId: optRef,
  clinicId: optRef,
  reason: short,
  visitType,
  accessInstructions: text,
  equipment: text,
  precautions: text,
  status: appointmentStatus,
  statusLog: z.array(z.object({ status: appointmentStatus, at: isoDateTime })),
  cancelReason: short,
  notes: text,
  consultationIds: z.array(ref),
  calendarExportedAt: isoDateTime.optional(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

// ---------------------------------------------------------------------------
// Consultas clínicas
// ---------------------------------------------------------------------------
export const EXAM_SYSTEMS = [
  'cardiovascular',
  'respiratory',
  'digestive',
  'dermatological',
  'ocular',
  'otic',
  'musculoskeletal',
  'neurological',
  'lymphNodes',
  'urogenital',
  'oral',
] as const;
export type ExamSystem = (typeof EXAM_SYSTEMS)[number];

export const consultationKind = z.enum(['consultation', 'control', 'emergency', 'procedure', 'vaccination']);
export type ConsultationKind = z.infer<typeof consultationKind>;

const listItem = z.object({ id: ref, text: z.string().max(1000) });

export const consultationSchema = z.object({
  ...base,
  patientId: ref,
  tutorId: ref,
  appointmentId: optRef,
  /** Clínica donde se realizó la atención. */
  clinicId: optRef,
  /** Monto de la clínica que corresponde a esta atención (si la clínica tiene varios). Es dato de cobro, no clínico. */
  clinicRateId: z.string().optional(),
  kind: consultationKind,
  followUpOfId: optRef,
  professionalName: z.string().max(200),
  startedAt: isoDateTime,
  status: z.enum(['draft', 'final', 'voided']),
  finalizedAt: isoDateTime.optional(),
  voidReason: short,
  /** Versión clínica: 1 al finalizar; aumenta con cada enmienda posterior. */
  version: z.number().int().min(1),
  reason: z.object({ main: short, ownerSymptoms: text, onset: short, evolution: text, related: text }),
  anamnesis: z.object({
    current: text,
    medical: text,
    diet: text,
    behaviorElimination: text,
    previousTreatments: text,
    other: text,
    custom: z.array(z.object({ id: ref, label: z.string().max(120), value: z.string().max(5000) })),
  }),
  exam: z.object({
    weightKg: z.number().positive().max(2000).optional(),
    temperatureC: z.number().min(20).max(46).optional(),
    heartRateBpm: z.number().int().min(1).max(500).optional(),
    respRateRpm: z.number().int().min(1).max(300).optional(),
    crtSec: z.number().min(0).max(20).optional(),
    mucous: z.object({ status: findingStatus, color: short, notes: short }),
    hydration: z.object({ status: findingStatus, dehydrationPct: z.number().min(0).max(30).optional(), notes: short }),
    bcs: z.object({ value: z.number().min(1).max(9).optional(), scale: z.union([z.literal(5), z.literal(9)]) }),
    generalState: finding,
    systems: z.partialRecord(z.enum(EXAM_SYSTEMS), finding),
    otherFindings: text,
    notes: text,
  }),
  assessment: z.object({
    problems: z.array(listItem),
    testsRequested: text,
    resultsAvailable: text,
    interpretation: text,
    prognosis: short,
  }),
  plan: z.object({
    homeCare: text,
    ownerRecommendations: text,
    pendingTests: text,
    referralTo: short,
    referralReason: text,
    controlDate: isoDate.optional(),
    finalNotes: text,
  }),
  followUp: z
    .object({
      symptomsEvolution: text,
      adherence: z.enum(['good', 'partial', 'poor', 'unknown']).optional(),
      adherenceNotes: short,
      clinicalResponse: text,
      adverseEffects: text,
      newFindings: text,
      adjustments: text,
      nextReview: isoDate.optional(),
    })
    .optional(),
  /** Campos reutilizados de otra consulta, de una plantilla o dictados por voz, con su estado de revisión. */
  provenance: z.array(
    z.object({ path: z.string(), source: z.enum(['copied', 'template', 'dictated']), fromId: optRef, reviewed: z.boolean() }),
  ),
  /** Transcripciones dictadas (texto tal como se dictó), para trazabilidad. */
  dictations: z.array(z.object({ id: ref, at: isoDateTime, text: z.string().max(20000) })).optional(),
});
export type Consultation = z.infer<typeof consultationSchema>;

export const diagnosisSchema = z.object({
  ...base,
  consultationId: ref,
  patientId: ref,
  kind: z.enum(['differential', 'presumptive', 'confirmed']),
  name: z.string().trim().min(1).max(300),
  status: z.enum(['active', 'chronic', 'resolved']),
  notes: short,
});
export type Diagnosis = z.infer<typeof diagnosisSchema>;

/** Cálculo de dosis revisado por la profesional antes de incorporarlo a una indicación. */
export const doseCalcRecord = z.object({
  weightKg: z.number().positive().optional(),
  weightSource: z.string().max(200).optional(),
  doseValue: z.number().positive(),
  doseUnit: z.string().max(20),
  concentrationValue: z.number().positive().optional(),
  concentrationUnit: z.string().max(30).optional(),
  amountPerAdmin: z.number().positive(),
  amountUnit: z.string().max(20),
  everyHours: z.number().positive().optional(),
  durationDays: z.number().positive().optional(),
  administrations: z.number().int().positive().optional(),
  totalAmount: z.number().positive().optional(),
  steps: z.array(z.string().max(500)),
  reviewedAt: isoDateTime,
});
export type DoseCalcRecord = z.infer<typeof doseCalcRecord>;

export const treatmentSchema = z.object({
  ...base,
  consultationId: ref,
  patientId: ref,
  kind: z.enum(['medication', 'procedure', 'other']),
  name: z.string().trim().min(1).max(300),
  activeIngredient: short,
  dose: short,
  route: short,
  frequency: short,
  durationDays: z.number().int().min(0).max(3650).optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  instructions: text,
  status: z.enum(['active', 'completed', 'suspended']),
  prescriptionId: optRef,
  /** Cálculo de dosis revisado, si la dosis se obtuvo con la calculadora. */
  doseCalc: doseCalcRecord.optional(),
});
export type Treatment = z.infer<typeof treatmentSchema>;

export const consultationVersionSchema = z.object({
  ...base,
  consultationId: ref,
  version: z.number().int().min(1),
  reason: z.string().max(2000),
  savedAt: isoDateTime,
  snapshot: z.object({ consultation: z.unknown(), diagnoses: z.array(z.unknown()), treatments: z.array(z.unknown()) }),
});
export type ConsultationVersion = z.infer<typeof consultationVersionSchema>;

// ---------------------------------------------------------------------------
// Recetas
// ---------------------------------------------------------------------------


export const prescriptionItemSchema = z.object({
  id: ref,
  medicationName: z.string().trim().min(1, { error: 'Indica el medicamento' }).max(200),
  activeIngredient: short,
  concentration: short,
  presentation: short,
  dose: z.string().trim().min(1, { error: 'Indica la dosis' }).max(300),
  route: short,
  frequency: short,
  duration: short,
  totalQuantity: short,
  instructions: text,
  warnings: text,
  antimicrobial: z.boolean(),
  controlled: z.boolean(),
  sagNumber: short,
  calc: doseCalcRecord.optional(),
});
export type PrescriptionItem = z.infer<typeof prescriptionItemSchema>;

export const prescriptionSchema = z.object({
  ...base,
  patientId: ref,
  tutorId: ref,
  consultationId: optRef,
  date: isoDate,
  status: z.enum(['draft', 'issued', 'voided']),
  issuedAt: isoDateTime.optional(),
  voidReason: short,
  professional: z.object({
    fullName: z.string().max(200),
    title: z.string().max(200),
    rut: short,
    licenseNumber: short,
    phone: short,
    email: short,
    address: short,
  }),
  patientSnap: z.object({
    name: z.string(),
    species: z.string(),
    breed: short,
    sex: short,
    age: short,
    weightKg: z.number().optional(),
    weightDate: short,
    microchip: short,
  }),
  tutorSnap: z.object({ fullName: z.string(), rut: short, phone: short, address: short }),
  items: z.array(prescriptionItemSchema),
  generalInstructions: text,
  notes: text,
});
export type Prescription = z.infer<typeof prescriptionSchema>;

// ---------------------------------------------------------------------------
// Vacunas y desparasitaciones
// ---------------------------------------------------------------------------
export const vaccinationSchema = z.object({
  ...base,
  patientId: ref,
  consultationId: optRef,
  date: isoDate,
  vaccineName: z.string().trim().min(1, { error: 'Indica la vacuna' }).max(200),
  vaccineType: short,
  manufacturer: short,
  lotNumber: short,
  /** Vencimiento del PRODUCTO (envase). No confundir con la próxima dosis del paciente. */
  productExpiry: isoDate.optional(),
  dose: short,
  route: z.enum(['SC', 'IM', 'IN', 'oral', 'other']).optional(),
  site: short,
  professionalName: z.string().max(200),
  notes: text,
  /** Próxima dosis o refuerzo del PACIENTE. */
  nextDueDate: isoDate.optional(),
  nextDueSource: z.enum(['manual', 'protocol']).optional(),
  protocolId: optRef,
  inventoryItemId: optRef,
  inventoryLotId: optRef,
  status: z.enum(['applied', 'voided']),
  voidReason: short,
});
export type Vaccination = z.infer<typeof vaccinationSchema>;

export const dewormingSchema = z.object({
  ...base,
  patientId: ref,
  consultationId: optRef,
  date: isoDate,
  kind: z.enum(['internal', 'external', 'both']),
  product: z.string().trim().min(1, { error: 'Indica el producto' }).max(200),
  activeIngredient: short,
  weightKgUsed: z.number().positive().max(2000).optional(),
  weightSource: z.enum(['measured_today', 'last_record', 'owner_reported']).optional(),
  dose: short,
  route: z.enum(['oral', 'topical', 'SC', 'other']).optional(),
  protocolApplied: short,
  protocolId: optRef,
  nextDueDate: isoDate.optional(),
  nextDueSource: z.enum(['manual', 'protocol']).optional(),
  lotNumber: short,
  productExpiry: isoDate.optional(),
  professionalName: z.string().max(200),
  notes: text,
  inventoryItemId: optRef,
  inventoryLotId: optRef,
  status: z.enum(['applied', 'voided']),
  voidReason: short,
});
export type Deworming = z.infer<typeof dewormingSchema>;

// ---------------------------------------------------------------------------
// Exámenes, adjuntos y documentos
// ---------------------------------------------------------------------------
export const examType = z.enum([
  'hemogram',
  'biochemistry',
  'urinalysis',
  'coproparasitology',
  'cytology',
  'culture',
  'radiography',
  'ultrasound',
  'rapid_test',
  'histopathology',
  'other',
]);
export const examStatus = z.enum(['requested', 'sampled', 'sent', 'received', 'reviewed', 'cancelled']);
export type ExamStatus = z.infer<typeof examStatus>;

/** Valor de un examen. El rango es el informado por el laboratorio: la app no inventa rangos. */
export const labValueSchema = z.object({
  id: ref,
  /** Código del catálogo (src/features/exams/analytes.ts) o "custom:<nombre>" para valores propios. */
  analyte: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  value: z.number().optional(),
  /** Resultado cualitativo (negativo, trazas, ++…). */
  text: z.string().max(200).optional(),
  unit: z.string().max(40).optional(),
  refLow: z.number().optional(),
  refHigh: z.number().optional(),
  note: z.string().max(500).optional(),
});
export type LabValue = z.infer<typeof labValueSchema>;

export const examSchema = z.object({
  ...base,
  patientId: ref,
  consultationId: optRef,
  type: examType,
  name: short,
  requestedAt: isoDate,
  lab: short,
  sampleDate: isoDate.optional(),
  status: examStatus,
  results: text,
  resultsSource: z.enum(['transcribed', 'attachment', 'professional']).optional(),
  receivedAt: isoDate.optional(),
  interpretation: text,
  followUpAction: text,
  reviewedAt: isoDateTime.optional(),
  /** Valores medidos (para comparar su evolución entre exámenes). */
  values: z.array(labValueSchema).optional(),
});
export type Exam = z.infer<typeof examSchema>;

export const attachmentSchema = z.object({
  ...base,
  ownerKind: z.enum(['patient', 'consultation', 'exam', 'document', 'profile', 'study', 'derm']),
  patientId: optRef,
  consultationId: optRef,
  examId: optRef,
  studyId: optRef,
  dermExamId: optRef,
  /** Zona del cuerpo de la foto (dermatología), para compararla en el tiempo. */
  dermZone: z.string().max(60).optional(),
  documentId: optRef,
  kind: z.enum(['photo', 'document', 'lab_result', 'signature', 'logo', 'other']),
  fileName: z.string().max(300),
  mimeType: z.string().max(120),
  size: z.number().int().min(0),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  caption: short,
  takenAt: isoDate.optional(),
  blobId: ref,
  thumbBlobId: optRef,
});
export type Attachment = z.infer<typeof attachmentSchema>;

export const documentKind = z.enum([
  'clinical_report',
  'indications',
  'vaccine_certificate',
  'exam_order',
  'referral',
  'consent',
  'refusal',
]);
export type DocumentKind = z.infer<typeof documentKind>;

export const documentSchema = z.object({
  ...base,
  kind: documentKind,
  patientId: optRef,
  /** Indicaciones: otros pacientes del mismo tutor a los que también se dirige el documento. */
  otherPatientIds: z.array(ref).optional(),
  tutorId: optRef,
  consultationId: optRef,
  title: z.string().min(1).max(300),
  date: isoDate,
  status: z.enum(['draft', 'issued', 'voided']),
  issuedAt: isoDateTime.optional(),
  voidReason: short,
  fields: z.record(z.string(), z.string().max(20000)),
  signature: z
    .object({
      method: z.enum(['none', 'paper', 'drawn_on_screen']),
      signerName: short,
      signerRut: short,
      signedAt: isoDateTime.optional(),
      attachmentId: optRef,
    })
    .optional(),
  scanAttachmentId: optRef,
});
export type VetDocument = z.infer<typeof documentSchema>;

// ---------------------------------------------------------------------------
// Economía: cobros, pagos, gastos y presupuestos
// ---------------------------------------------------------------------------
export const lineItemSchema = z.object({
  id: ref,
  serviceId: optRef,
  description: z.string().trim().min(1, { error: 'Describe el ítem' }).max(300),
  category: chargeCategory,
  qty: z.number().positive({ error: 'La cantidad debe ser mayor que 0' }),
  unitPriceCLP: clp,
  discountCLP: clp,
});
export type LineItem = z.infer<typeof lineItemSchema>;

export const chargeSchema = z.object({
  ...base,
  tutorId: ref,
  patientId: optRef,
  consultationId: optRef,
  appointmentId: optRef,
  budgetId: optRef,
  date: isoDate,
  items: z.array(lineItemSchema).min(1, { error: 'Agrega al menos un ítem' }),
  discountCLP: clp,
  notes: text,
  voided: z.boolean(),
  voidReason: short,
});
export type Charge = z.infer<typeof chargeSchema>;

export const paymentSchema = z.object({
  ...base,
  chargeId: ref,
  tutorId: ref,
  date: isoDate,
  amountCLP: z.number().int().positive({ error: 'El monto debe ser mayor que 0' }),
  methodId: ref,
  methodName: z.string().max(120),
  reference: short,
  notes: short,
  voided: z.boolean(),
  voidReason: short,
});
export type Payment = z.infer<typeof paymentSchema>;

export const expenseCategory = z.enum(['travel', 'fuel', 'tolls_parking', 'medication', 'supply', 'lab', 'equipment', 'other']);
export type ExpenseCategory = z.infer<typeof expenseCategory>;

export const expenseSchema = z.object({
  ...base,
  date: isoDate,
  category: expenseCategory,
  description: z.string().trim().min(1, { error: 'Describe el gasto' }).max(300),
  amountCLP: z.number().int().positive({ error: 'El monto debe ser mayor que 0' }),
  km: z.number().min(0).max(100000).optional(),
  consultationId: optRef,
  appointmentId: optRef,
  patientId: optRef,
  notes: short,
});
export type Expense = z.infer<typeof expenseSchema>;

export const budgetSchema = z.object({
  ...base,
  tutorId: ref,
  patientId: optRef,
  date: isoDate,
  validUntil: isoDate.optional(),
  items: z.array(lineItemSchema).min(1, { error: 'Agrega al menos un ítem' }),
  discountCLP: clp,
  notes: text,
  status: z.enum(['draft', 'sent', 'accepted', 'rejected', 'expired']),
  chargeId: optRef,
});
export type Budget = z.infer<typeof budgetSchema>;

// ---------------------------------------------------------------------------
// Inventario
// ---------------------------------------------------------------------------
export const inventoryItemSchema = z.object({
  ...base,
  name: z.string().trim().min(1, { error: 'Indica el nombre del producto' }).max(200),
  category: z.enum(['medication', 'vaccine', 'antiparasitic', 'supply', 'other']),
  presentation: short,
  concentration: short,
  unit: z.string().min(1).max(40),
  minStock: z.number().min(0).optional(),
  active: z.boolean(),
  notes: text,
});
export type InventoryItem = z.infer<typeof inventoryItemSchema>;

export const inventoryLotSchema = z.object({
  ...base,
  itemId: ref,
  lotNumber: short,
  expiryDate: isoDate.optional(),
  notes: short,
});
export type InventoryLot = z.infer<typeof inventoryLotSchema>;

export const movementType = z.enum(['in', 'out', 'use', 'adjust', 'expired', 'loss']);
export type MovementType = z.infer<typeof movementType>;

export const inventoryMovementSchema = z.object({
  ...base,
  itemId: ref,
  lotId: optRef,
  date: isoDate,
  type: movementType,
  /** Cantidad en la unidad del producto. Positiva, salvo en ajustes donde el signo indica el sentido. */
  quantity: z.number().refine((n) => n !== 0 && Number.isFinite(n), { error: 'La cantidad no puede ser 0' }),
  consultationId: optRef,
  patientId: optRef,
  vaccinationId: optRef,
  dewormingId: optRef,
  unitCostCLP: clp.optional(),
  notes: short,
});
export type InventoryMovement = z.infer<typeof inventoryMovementSchema>;

// ---------------------------------------------------------------------------
// Tareas, recordatorios, auditoría y borradores
// ---------------------------------------------------------------------------
export const taskSchema = z.object({
  ...base,
  title: z.string().trim().min(1, { error: 'Escribe la tarea' }).max(300),
  type: z.enum(['review_results', 'contact_owner', 'schedule_control', 'complete_docs', 'other']),
  dueDate: isoDate.optional(),
  status: z.enum(['pending', 'in_progress', 'done', 'dismissed']),
  assignee: short,
  patientId: optRef,
  consultationId: optRef,
  examId: optRef,
  notes: text,
  completedAt: isoDateTime.optional(),
});
export type Task = z.infer<typeof taskSchema>;

export const reminderSchema = z.object({
  ...base,
  title: short,
  date: isoDate,
  kind: z.enum(['appointment', 'vaccine', 'deworming', 'control', 'exam', 'followup', 'payment', 'other']),
  patientId: optRef,
  tutorId: optRef,
  /** Para recordatorios derivados (p. ej. 'vaccination:<id>'): guarda solo su estado. */
  sourceKey: short,
  status: z.enum(['pending', 'done', 'dismissed']),
  contactedAt: isoDateTime.optional(),
  notes: short,
  calendarExportedAt: isoDateTime.optional(),
});
export type Reminder = z.infer<typeof reminderSchema>;

export const auditSchema = z.object({
  ...base,
  at: isoDateTime,
  entity: z.string(),
  entityId: z.string(),
  action: z.enum(['create', 'update', 'finalize', 'amend', 'void', 'delete', 'merge', 'anonymize', 'export', 'import', 'restore']),
  summary: z.string().max(1000).optional(),
  changes: z.array(z.object({ field: z.string(), before: z.string().optional(), after: z.string().optional() })).optional(),
  reason: z.string().max(2000).optional(),
});
export type AuditEntry = z.infer<typeof auditSchema>;

export const draftSchema = z.object({
  ...base,
  data: z.unknown(),
});
export type Draft = z.infer<typeof draftSchema>;

// ---------------------------------------------------------------------------
// Registro de tablas
// ---------------------------------------------------------------------------
export const schemas = {
  profile: profileSchema,
  settings: settingsSchema,
  species: speciesSchema,
  services: serviceSchema,
  medicationRefs: medicationRefSchema,
  protocols: protocolSchema,
  templates: templateSchema,
  tutors: tutorSchema,
  clinics: clinicSchema,
  clinicVisits: clinicVisitSchema,
  patients: patientSchema,
  weights: weightSchema,
  renalStages: renalStageSchema,
  cardioStages: cardioStageSchema,
  bloodPressures: bloodPressureSchema,
  respRates: respRateSchema,
  dermExams: dermExamSchema,
  anesthesiaRecords: anesthesiaRecordSchema,
  eyeExams: eyeExamSchema,
  glucoseCurves: glucoseCurveSchema,
  seizures: seizureSchema,
  tumorMeasures: tumorMeasureSchema,
  oncoCycles: oncoCycleSchema,
  orthoExams: orthoExamSchema,
  dentalCharts: dentalChartSchema,
  behaviorIncidents: behaviorIncidentSchema,
  husbandryLogs: husbandryLogSchema,
  imagingStudies: imagingStudySchema,
  appointments: appointmentSchema,
  consultations: consultationSchema,
  diagnoses: diagnosisSchema,
  treatments: treatmentSchema,
  consultationVersions: consultationVersionSchema,
  prescriptions: prescriptionSchema,
  vaccinations: vaccinationSchema,
  dewormings: dewormingSchema,
  exams: examSchema,
  attachments: attachmentSchema,
  documents: documentSchema,
  charges: chargeSchema,
  payments: paymentSchema,
  expenses: expenseSchema,
  budgets: budgetSchema,
  inventoryItems: inventoryItemSchema,
  inventoryLots: inventoryLotSchema,
  inventoryMovements: inventoryMovementSchema,
  tasks: taskSchema,
  reminders: reminderSchema,
  auditLog: auditSchema,
  drafts: draftSchema,
} as const;

export type Schemas = typeof schemas;
export type TableName = keyof Schemas;
export type EntityOf<T extends TableName> = z.infer<Schemas[T]>;
export type AnyEntity = EntityOf<TableName>;
export const TABLES = Object.keys(schemas) as TableName[];

/** Datos para crear un registro (los campos base se completan automáticamente). */
export type NewEntity<T extends TableName> = Omit<EntityOf<T>, 'id' | 'createdAt' | 'updatedAt' | 'rev'> & {
  id?: string;
};
