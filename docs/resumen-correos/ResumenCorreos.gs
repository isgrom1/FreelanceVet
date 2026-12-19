/**
 * Resumen diario de correos (FreelanceVet, etapa 3).
 *
 * Revisa tu Gmail una vez al día, busca correos con compromisos, plazos, pagos o pedidos y fechas,
 * y te envía a ti misma un resumen con los próximos días y los correos nuevos.
 *
 * Qué NO hace:
 *  - No responde, no borra, no mueve, no archiva ni marca correos: el permiso de Gmail es de solo lectura.
 *  - No usa IA ni envía nada a servicios externos: todo ocurre dentro de tu cuenta de Google.
 *  - Puede equivocarse (busca palabras y fechas): revisa siempre el correo original.
 *
 * Uso: ejecuta «instalar» una vez. Para probar sin programar nada, ejecuta «probar».
 * Para apagarlo, ejecuta «desinstalar».
 */

const CONFIG = {
  /** Hora de Chile (0 a 23) en que llega el resumen. Llega dentro de esa hora. */
  HORA_DEL_RESUMEN: 7,
  /** Días hacia atrás que revisa la primera vez y en cada prueba. */
  DIAS_PRIMERA_VEZ: 3,
  /** Cuántos días hacia adelante muestra en «Próximos días». */
  DIAS_PROXIMOS: 7,
  /** Máximo de conversaciones que revisa en cada resumen. */
  MAX_CONVERSACIONES: 150,
  /** Si no encuentra nada, igual manda un correo corto avisando. */
  ENVIAR_SI_NO_HAY_NADA: true,
  /** Remitentes que nunca se incluyen (parte del correo o del nombre), por ejemplo: ['boletin@', 'Banco Ejemplo']. */
  EXCLUIR_REMITENTES: [],
};

// ---------------------------------------------------------------------------
// Funciones para ejecutar desde el editor
// ---------------------------------------------------------------------------

/** Programa el resumen diario y manda uno de prueba. */
function instalar() {
  desinstalar();
  ScriptApp.newTrigger('resumenDiario')
    .timeBased()
    .everyDays(1)
    .atHour(CONFIG.HORA_DEL_RESUMEN)
    .inTimezone('America/Santiago')
    .create();
  probar();
}

/** Deja de enviar el resumen diario. */
function desinstalar() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'resumenDiario')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

/** Manda un resumen de prueba con los últimos días, sin cambiar lo guardado. */
function probar() {
  generar_(true);
}

/** Lo ejecuta el programador cada día. */
function resumenDiario() {
  generar_(false);
}

// ---------------------------------------------------------------------------
// Resumen
// ---------------------------------------------------------------------------

const DIA_MS = 24 * 60 * 60 * 1000;

function generar_(esPrueba) {
  const props = PropertiesService.getUserProperties();
  const ahora = new Date();
  const ultima = Number(props.getProperty('ultimaRevision')) || 0;
  const desdeMs = esPrueba || !ultima
    ? ahora.getTime() - CONFIG.DIAS_PRIMERA_VEZ * DIA_MS
    : Math.max(ultima, ahora.getTime() - 7 * DIA_MS);
  const yo = Session.getEffectiveUser().getEmail();

  const encontrados = buscarNuevos_(desdeMs, yo);
  const nuevos = encontrados.pendientes;
  const otros = encontrados.otros;

  // Fechas de correos anteriores que aún no pasan (solo asunto, remitente y fecha; nunca el texto del correo).
  const hoy = inicioDelDia_(ahora).getTime();
  const guardados = leerGuardados_(props).filter((g) => g.fecha >= hoy);
  const porHilo = {};
  guardados.forEach((g) => (porHilo[g.hilo] = g));
  nuevos.filter((n) => n.fecha !== null).forEach((n) => {
    porHilo[n.hilo] = { hilo: n.hilo, asunto: n.asunto, de: n.de, tipo: n.tipo, fecha: n.fecha };
  });
  const conFecha = Object.keys(porHilo).map((k) => porHilo[k]);
  const limite = hoy + (CONFIG.DIAS_PROXIMOS + 1) * DIA_MS;
  const proximos = conFecha.filter((g) => g.fecha < limite).sort((a, b) => a.fecha - b.fecha);

  if (!esPrueba) {
    guardarGuardados_(props, conFecha);
    props.setProperty('ultimaRevision', String(ahora.getTime()));
  }

  if (!nuevos.length && !proximos.length && !otros.length && !CONFIG.ENVIAR_SI_NO_HAY_NADA) return;

  const fechaTxt = Utilities.formatDate(ahora, 'America/Santiago', 'dd-MM-yyyy');
  const asunto = (esPrueba ? '[Prueba] ' : '') + 'Resumen de correos · ' + fechaTxt +
    (proximos.length ? ' · ' + proximos.length + ' con fecha próxima' : '');
  MailApp.sendEmail({
    to: yo,
    subject: asunto,
    name: 'Resumen de correos',
    htmlBody: armarHtml_(proximos, nuevos, otros, yo, hoy, esPrueba, desdeMs),
  });
}

function buscarNuevos_(desdeMs, yo) {
  const consulta = 'in:inbox after:' + Math.floor(desdeMs / 1000) +
    ' -category:promotions -category:social -category:forums -category:purchases';
  const hilos = GmailApp.search(consulta, 0, CONFIG.MAX_CONVERSACIONES);
  const yoMin = yo.toLowerCase();
  const excluir = CONFIG.EXCLUIR_REMITENTES.map((x) => String(x).toLowerCase()).filter(Boolean);
  const resultado = [];
  const otros = [];
  hilos.forEach((h) => {
    // Solo el mensaje más reciente de cada conversación que no sea tuyo.
    const mensajes = h.getMessages().filter((m) => m.getDate().getTime() >= desdeMs);
    for (let i = mensajes.length - 1; i >= 0; i--) {
      const m = mensajes[i];
      const de = m.getFrom();
      const deMin = de.toLowerCase();
      if (deMin.indexOf(yoMin) >= 0) continue;
      if (excluir.some((x) => deMin.indexOf(x) >= 0)) break;
      if (m.getHeader('List-Unsubscribe')) break; // boletines y envíos masivos
      const automatico = /(no-?reply|noreply|notificaci|notification|mailer|newsletter|info@)/i.test(de);
      const a = analizarCorreo_(m.getSubject() || '', m.getPlainBody() || '', m.getDate(), automatico);
      if (a) {
        resultado.push({
          hilo: h.getId(),
          asunto: recortar_(m.getSubject() || '(sin asunto)', 120),
          de: nombreRemitente_(de),
          recibido: m.getDate().getTime(),
          tipo: a.tipo,
          fecha: a.fecha,
          fragmentos: a.fragmentos,
        });
      } else if (!automatico) {
        // Escrito por una persona pero sin señales claras: igual se lista, para que nada se pierda.
        otros.push({ hilo: h.getId(), asunto: recortar_(m.getSubject() || '(sin asunto)', 120), de: nombreRemitente_(de), recibido: m.getDate().getTime() });
      }
      break;
    }
  });
  const porFecha = (a, b) => b.recibido - a.recibido;
  return { pendientes: resultado.sort(porFecha), otros: otros.sort(porFecha) };
}

// ---------------------------------------------------------------------------
// Detección (sin IA: palabras clave y fechas en español)
// ---------------------------------------------------------------------------

/** conFecha: el grupo solo cuenta si la misma oración trae una fecha. */
const GRUPOS = [
  { tipo: 'Plazo', conFecha: false, re: /\b(plazos?|vence|vencen|vencimiento|fecha l[ií]mite|a m[aá]s tardar|impostergable)/i },
  { tipo: 'Plazo', conFecha: true, re: /\b(antes del?|hasta el)\b/i },
  { tipo: 'Agenda', conFecha: true, re: /\b(reuni[oó]n|cita|agend|atend|atenci[oó]n|horas?\b|horitas|turno|control|cirug[ií]a|procedimiento|capacitaci[oó]n|charla|congreso|curso|webinar|visita)/i },
  { tipo: 'Pago', conFecha: false, re: /\b(boletas? de honorarios|honorarios|liquidaci[oó]n|rendici[oó]n)\b/i },
  { tipo: 'Pago', conFecha: true, re: /\b(pagos?|pagar|boletas?|facturas?|transferencia|cobros?)\b/i },
  { tipo: 'Pedido', conFecha: false, re: /(¿\s*(?:podr[ií]as|puedes|podemos|me confirmas|confirmas|me avisas|te parece)|\bnecesito\b|\bnecesitamos\b|\bconfirmar\b|\bfavor (?:de )?(?:enviar|responder|revisar|confirmar)|\bquedo atent[ao]|\besperamos (?:tu|su) respuesta|\bme avisas\b)/i },
];
const ORDEN_TIPOS = ['Plazo', 'Agenda', 'Pago', 'Pedido'];
const RUIDO = /(no (?:respond|contest)as? (?:a )?este correo|correo (?:generado|enviado) autom[aá]ticamente|darte de baja|unsubscribe|m[eé]todo de pago|tu recibo|tu viaje|tu pedido)/i;
/** Pregunta escrita por una persona (no por un sistema): suele ser algo que responder. */
const PREGUNTA = /¿[^?]{8,}\?/;

function analizarCorreo_(asunto, cuerpo, recibido, automatico) {
  const texto = asunto + '.\n' + limpiarCuerpo_(cuerpo, /^\s*(fwd?|rv|reenv)/i.test(asunto));
  const oraciones = texto.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 3);
  const hoy = inicioDelDia_(new Date()).getTime();
  let tipo = null;
  let fecha = null;
  const fragmentos = [];
  oraciones.forEach((o) => {
    if (RUIDO.test(o)) return;
    const fechas = encontrarFechas_(o, recibido).map((d) => d.getTime()).filter((t) => t >= hoy);
    let grupo = GRUPOS.find((g) => g.re.test(o) && (!g.conFecha || fechas.length));
    if (!grupo && !automatico && PREGUNTA.test(o)) grupo = { tipo: 'Pedido' };
    if (!grupo) return;
    if (!tipo || ORDEN_TIPOS.indexOf(grupo.tipo) < ORDEN_TIPOS.indexOf(tipo)) tipo = grupo.tipo;
    if (fechas.length) {
      const f = Math.min.apply(null, fechas);
      if (fecha === null || f < fecha) fecha = f;
    }
    if (fragmentos.length < 2) fragmentos.push(recortar_(o, 220));
  });
  return tipo ? { tipo: tipo, fecha: fecha, fragmentos: fragmentos } : null;
}

/**
 * Quita lo citado de correos anteriores («El … escribió:», líneas con «>») y acorta.
 * En los reenviados (Fwd, RV) se conserva todo el correo reenviado, que es lo importante, sin su encabezado.
 */
function limpiarCuerpo_(cuerpo, esReenvio) {
  const lineas = cuerpo.split(/\r?\n/);
  const salida = [];
  let enEncabezado = false;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^\s*>/.test(l) && !esReenvio) continue;
    if (/^\s*-{2,}.*(reenviado|forwarded)/i.test(l)) {
      enEncabezado = true;
      continue;
    }
    if (enEncabezado) {
      if (/^\s*(de|from|date|fecha|subject|asunto|to|para|cc):/i.test(l)) continue;
      enEncabezado = false;
    }
    // En un reenvío lo citado es justamente lo que te mandaron: no se corta.
    if (!esReenvio && /^\s*(El .{5,160} escribi[oó]:|On .{5,160} wrote:|-{2,}\s*(Mensaje original|Original Message))/i.test(l)) break;
    salida.push(l.replace(/^\s*(>\s?)+/, ''));
  }
  return salida.join('\n').slice(0, 5000);
}

const MESES = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };
const DIAS_SEMANA = { domingo: 0, lunes: 1, martes: 2, 'miércoles': 3, miercoles: 3, jueves: 4, viernes: 5, 'sábado': 6, sabado: 6 };

/** Fechas mencionadas en un texto, relativas al día en que llegó el correo. */
function encontrarFechas_(texto, base) {
  const t = texto.toLowerCase();
  const b0 = inicioDelDia_(base);
  const res = [];
  const conAnio = (d, m, y) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return;
    let anio = y;
    if (anio === undefined) {
      anio = b0.getFullYear();
      if (new Date(anio, m, d).getTime() < b0.getTime() - 60 * DIA_MS) anio += 1;
    } else if (anio < 100) {
      anio += 2000;
    }
    const f = new Date(anio, m, d);
    if (f.getMonth() === m && f.getDate() === d) res.push(f);
  };
  let m;
  const reNum = /(?:^|[^\d])(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}|\d{2}))?(?!\d)/g;
  while ((m = reNum.exec(t))) conAnio(Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : undefined);
  const reTxt = /(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de|del)\s+(\d{4}))?/g;
  while ((m = reTxt.exec(t))) conAnio(Number(m[1]), MESES[m[2]], m[3] ? Number(m[3]) : undefined);
  const mas = (n) => res.push(new Date(b0.getFullYear(), b0.getMonth(), b0.getDate() + n));
  let resto = t;
  if (/pasado\s+mañana/.test(resto)) {
    mas(2);
    resto = resto.replace(/pasado\s+mañana/g, ' ');
  }
  if (/(?<!\b(?:la|esta|una|cada)\s)\bmañana\b/.test(resto)) mas(1);
  if (/\bhoy\b/.test(resto)) mas(0);
  // «el lunes 22»: manda el número del día.
  const reDiaNum = /\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(\d{1,2})(?![\d:\/-])/g;
  while ((m = reDiaNum.exec(t))) {
    const d = Number(m[1]);
    const mes = d < b0.getDate() ? b0.getMonth() + 1 : b0.getMonth();
    conAnio(d, mes % 12, mes > 11 ? b0.getFullYear() + 1 : undefined);
  }
  // «el viernes», «antes del viernes», «el próximo martes» (sin número de día).
  const reDia = /\b(el|del|este|esta|pr[oó]ximo)\s+(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b(?!\s+\d)/g;
  while ((m = reDia.exec(t))) {
    const objetivo = DIAS_SEMANA[m[2]];
    let delta = (objetivo - b0.getDay() + 7) % 7;
    if (delta === 0 && m[1] !== 'este') delta = 7;
    mas(delta);
  }
  return res;
}

// ---------------------------------------------------------------------------
// Correo del resumen
// ---------------------------------------------------------------------------

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function etiquetaFecha_(ms, hoy) {
  const d = new Date(ms);
  const dias = Math.round((inicioDelDia_(d).getTime() - hoy) / DIA_MS);
  const base = DIAS_CORTOS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES_CORTOS[d.getMonth()];
  if (dias === 0) return 'Hoy (' + base + ')';
  if (dias === 1) return 'Mañana (' + base + ')';
  return base;
}

function armarHtml_(proximos, nuevos, otros, yo, hoy, esPrueba, desdeMs) {
  const enlace = (hilo) => 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(yo) + '#all/' + hilo;
  const fila = (txt) => '<p style="margin:0 0 10px">' + txt + '</p>';
  let html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a29;max-width:640px">';
  if (esPrueba) html += fila('<i>Resumen de prueba con los correos de los últimos ' + CONFIG.DIAS_PRIMERA_VEZ + ' días.</i>');

  html += '<h2 style="font-size:17px;color:#1f5f56;margin:16px 0 8px">Próximos ' + CONFIG.DIAS_PROXIMOS + ' días</h2>';
  if (!proximos.length) html += fila('Nada con fecha en los correos revisados.');
  proximos.forEach((p) => {
    html += fila('<b>' + esc_(etiquetaFecha_(p.fecha, hoy)) + '</b> · ' + esc_(p.tipo) + '<br><a href="' + enlace(p.hilo) + '">' +
      esc_(p.asunto) + '</a> <span style="color:#6b7675">· ' + esc_(p.de) + '</span>');
  });

  const desdeTxt = Utilities.formatDate(new Date(desdeMs), 'America/Santiago', 'dd-MM HH:mm');
  html += '<h2 style="font-size:17px;color:#1f5f56;margin:20px 0 8px">Correos nuevos con posibles pendientes (desde ' + desdeTxt + ')</h2>';
  if (!nuevos.length) html += fila('No encontré compromisos, plazos, pagos ni pedidos en los correos nuevos.');
  ORDEN_TIPOS.forEach((tipo) => {
    const lista = nuevos.filter((n) => n.tipo === tipo);
    if (!lista.length) return;
    html += '<h3 style="font-size:15px;margin:14px 0 6px">' + esc_(tipo) + ' (' + lista.length + ')</h3>';
    lista.forEach((n) => {
      html += '<div style="margin:0 0 12px;padding-left:10px;border-left:3px solid #d8d2c6">' +
        '<a href="' + enlace(n.hilo) + '"><b>' + esc_(n.asunto) + '</b></a><br><span style="color:#6b7675">' + esc_(n.de) +
        (n.fecha !== null ? ' · fecha: ' + esc_(etiquetaFecha_(n.fecha, hoy)) : '') + '</span>' +
        n.fragmentos.map((f) => '<br>«' + esc_(f) + '»').join('') + '</div>';
    });
  });

  if (otros.length) {
    html += '<h2 style="font-size:17px;color:#1f5f56;margin:20px 0 8px">Otros correos de personas (' + otros.length + ')</h2>';
    html += fila('<span style="color:#6b7675">No encontré fechas ni pedidos en estos, pero los escribió una persona: revísalos por si acaso.</span>');
    otros.forEach((o) => {
      html += fila('<a href="' + enlace(o.hilo) + '">' + esc_(o.asunto) + '</a> <span style="color:#6b7675">· ' + esc_(o.de) + '</span>');
    });
  }

  html += '<p style="margin:24px 0 0;font-size:12px;color:#6b7675">Lo genera un script en tu propia cuenta de Google, ' +
    'que solo lee tu correo: no responde, no borra ni mueve nada, y no usa IA. Busca palabras y fechas, así que puede equivocarse: ' +
    'revisa el correo original.</p></div>';
  return html;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function inicioDelDia_(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function recortar_(s, n) {
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function nombreRemitente_(de) {
  const m = /^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/.exec(de);
  return recortar_(m ? m[1] : de, 50);
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Se guardan solo asunto, remitente, tipo y fecha (nunca el texto), con el límite de tamaño de Google. */
function leerGuardados_(props) {
  try {
    return JSON.parse(props.getProperty('proximos') || '[]');
  } catch (e) {
    return [];
  }
}

function guardarGuardados_(props, lista) {
  let l = lista
    .map((g) => ({ hilo: g.hilo, asunto: recortar_(g.asunto, 80), de: recortar_(g.de, 40), tipo: g.tipo, fecha: g.fecha }))
    .sort((a, b) => a.fecha - b.fecha);
  let json = JSON.stringify(l);
  while (json.length > 8500 && l.length) {
    l = l.slice(0, l.length - 1); // se descartan primero las fechas más lejanas
    json = JSON.stringify(l);
  }
  props.setProperty('proximos', json);
}
