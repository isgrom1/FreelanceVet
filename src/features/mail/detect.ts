/**
 * Detección de posibles pendientes en correos, sin IA: palabras clave y fechas en español.
 * Es la misma lógica del script «Resumen de correos» (docs/resumen-correos/ResumenCorreos.gs), pero se ejecuta en el
 * dispositivo. Puede equivocarse: la pantalla siempre enlaza al correo original.
 */

export type MailKind = 'Plazo' | 'Agenda' | 'Pago' | 'Pedido';
export const KIND_ORDER: MailKind[] = ['Plazo', 'Agenda', 'Pago', 'Pedido'];

export interface MailAnalysis {
  kind: MailKind;
  /** Fecha más próxima mencionada (inicio del día, ms) que no ha pasado, o null. */
  date: number | null;
  /** Hasta dos frases donde se encontró. */
  snippets: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** conDate: el grupo solo cuenta si la misma oración trae una fecha. */
const GROUPS: { kind: MailKind; needsDate: boolean; re: RegExp }[] = [
  { kind: 'Plazo', needsDate: false, re: /\b(plazos?|vence|vencen|vencimiento|fecha l[ií]mite|a m[aá]s tardar|impostergable)/i },
  { kind: 'Plazo', needsDate: true, re: /\b(antes del?|hasta el)\b/i },
  {
    kind: 'Agenda',
    needsDate: true,
    re: /\b(reuni[oó]n|cita|agend|atend|atenci[oó]n|horas?\b|horitas|turno|control|cirug[ií]a|procedimiento|capacitaci[oó]n|charla|congreso|curso|webinar|visita)/i,
  },
  { kind: 'Pago', needsDate: false, re: /\b(boletas? de honorarios|honorarios|liquidaci[oó]n|rendici[oó]n)\b/i },
  { kind: 'Pago', needsDate: true, re: /\b(pagos?|pagar|boletas?|facturas?|transferencia|cobros?)\b/i },
  {
    kind: 'Pedido',
    needsDate: false,
    re: /(¿\s*(?:podr[ií]as|puedes|podemos|me confirmas|confirmas|me avisas|te parece)|\bnecesito\b|\bnecesitamos\b|\bconfirmar\b|\bfavor (?:de )?(?:enviar|responder|revisar|confirmar)|\bquedo atent[ao]|\besperamos (?:tu|su) respuesta|\bme avisas\b)/i,
  },
];
const NOISE =
  /(no (?:respond|contest)as? (?:a )?este correo|correo (?:generado|enviado) autom[aá]ticamente|darte de baja|unsubscribe|m[eé]todo de pago|tu recibo|tu viaje|tu pedido)/i;
/** Pregunta escrita por una persona (no por un sistema): suele ser algo que responder. */
const QUESTION = /¿[^?]{8,}\?/;
/** Remitentes automáticos. */
export const AUTOMATIC_SENDER = /(no-?reply|noreply|notificaci|notification|mailer|newsletter|info@)/i;

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function clip(s: string, n: number): string {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** «Nombre <correo@dominio>» → «Nombre». */
export function senderName(from: string): string {
  const m = /^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/.exec(from);
  return clip(m ? m[1] : from, 50);
}

export function analyzeMail(subject: string, body: string, received: Date, automatic: boolean, now = new Date()): MailAnalysis | null {
  const text = `${subject}.\n${cleanBody(body, /^\s*(fwd?|rv|reenv)/i.test(subject))}`;
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
  const today = startOfDay(now).getTime();
  let kind: MailKind | null = null;
  let date: number | null = null;
  const snippets: string[] = [];
  for (const o of sentences) {
    if (NOISE.test(o)) continue;
    const dates = findDates(o, received)
      .map((d) => d.getTime())
      .filter((t) => t >= today);
    let found: MailKind | null = GROUPS.find((g) => g.re.test(o) && (!g.needsDate || dates.length))?.kind ?? null;
    if (!found && !automatic && QUESTION.test(o)) found = 'Pedido';
    if (!found) continue;
    if (!kind || KIND_ORDER.indexOf(found) < KIND_ORDER.indexOf(kind)) kind = found;
    if (dates.length) {
      const f = Math.min(...dates);
      if (date === null || f < date) date = f;
    }
    if (snippets.length < 2) snippets.push(clip(o, 220));
  }
  return kind ? { kind, date, snippets } : null;
}

/**
 * Quita lo citado de correos anteriores («El … escribió:», líneas con «>») y acorta.
 * En los reenviados (Fwd, RV) se conserva el correo reenviado, que es lo importante, sin su encabezado.
 */
export function cleanBody(body: string, isForward: boolean): string {
  const lines = body.split(/\r?\n/);
  const out: string[] = [];
  let inHeader = false;
  for (const l of lines) {
    if (/^\s*>/.test(l) && !isForward) continue;
    if (/^\s*-{2,}.*(reenviado|forwarded)/i.test(l)) {
      inHeader = true;
      continue;
    }
    if (inHeader) {
      if (/^\s*(de|from|date|fecha|subject|asunto|to|para|cc):/i.test(l)) continue;
      inHeader = false;
    }
    if (!isForward && /^\s*(El .{5,160} escribi[oó]:|On .{5,160} wrote:|-{2,}\s*(Mensaje original|Original Message))/i.test(l)) break;
    out.push(l.replace(/^\s*(>\s?)+/, ''));
  }
  return out.join('\n').slice(0, 5000);
}

const MONTHS: Record<string, number> = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7,
  septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
};
const WEEKDAYS: Record<string, number> = {
  domingo: 0, lunes: 1, martes: 2, 'miércoles': 3, miercoles: 3, jueves: 4, viernes: 5, 'sábado': 6, sabado: 6,
};

/** Fechas mencionadas en un texto, relativas al día en que llegó el correo. */
export function findDates(text: string, base: Date): Date[] {
  const t = text.toLowerCase();
  const b0 = startOfDay(base);
  const res: Date[] = [];
  const withYear = (d: number, m: number, y?: number) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return;
    let year = y;
    if (year === undefined) {
      year = b0.getFullYear();
      if (new Date(year, m, d).getTime() < b0.getTime() - 60 * DAY_MS) year += 1;
    } else if (year < 100) {
      year += 2000;
    }
    const f = new Date(year, m, d);
    if (f.getMonth() === m && f.getDate() === d) res.push(f);
  };
  let m: RegExpExecArray | null;
  const reNum = /(?:^|[^\d])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?!\d)/g;
  while ((m = reNum.exec(t))) withYear(Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : undefined);
  const reTxt = /(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de|del)\s+(\d{4}))?/g;
  while ((m = reTxt.exec(t))) withYear(Number(m[1]), MONTHS[m[2]], m[3] ? Number(m[3]) : undefined);
  const plus = (n: number) => res.push(new Date(b0.getFullYear(), b0.getMonth(), b0.getDate() + n));
  let rest = t;
  if (/pasado\s+mañana/.test(rest)) {
    plus(2);
    rest = rest.replace(/pasado\s+mañana/g, ' ');
  }
  if (/(?<!\b(?:la|esta|una|cada)\s)\bmañana\b/.test(rest)) plus(1);
  if (/\bhoy\b/.test(rest)) plus(0);
  // «el lunes 22»: manda el número del día.
  const reDayNum = /\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(\d{1,2})(?![\d:/-])/g;
  while ((m = reDayNum.exec(t))) {
    const d = Number(m[1]);
    const month = d < b0.getDate() ? b0.getMonth() + 1 : b0.getMonth();
    withYear(d, month % 12, month > 11 ? b0.getFullYear() + 1 : undefined);
  }
  // «el viernes», «antes del viernes», «el próximo martes» (sin número de día).
  const reDay = /\b(el|del|este|esta|pr[oó]ximo)\s+(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b(?!\s+\d)/g;
  while ((m = reDay.exec(t))) {
    const target = WEEKDAYS[m[2]] ?? WEEKDAYS[m[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    let delta = (target - b0.getDay() + 7) % 7;
    if (delta === 0 && m[1] !== 'este') delta = 7;
    plus(delta);
  }
  return res;
}
