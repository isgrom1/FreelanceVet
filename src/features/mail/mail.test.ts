import { describe, expect, it } from 'vitest';
import { analyzeMail, cleanBody, findDates, senderName } from './detect';
import { decodeBase64Url, gmailLink, plainBody } from './gmail';

const NOW = new Date(2026, 11, 19, 9, 0); // sábado 19-12-2026
const day = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

describe('pendientes del correo: detección', () => {
  it('encuentra un plazo con fecha numérica y lo clasifica', () => {
    const a = analyzeMail('Boletas de diciembre', 'Hola, el plazo para enviar la boleta de honorarios vence el 23/12.', NOW, false, NOW);
    expect(a?.kind).toBe('Plazo');
    expect(a?.date).toBe(day(2026, 11, 23));
    expect(a?.snippets[0]).toContain('vence el 23/12');
  });

  it('reconoce una cita con día de la semana y «mañana»', () => {
    expect(analyzeMail('Control', 'Te confirmo la cita mañana a las 10.', NOW, false, NOW)?.date).toBe(day(2026, 11, 20));
    expect(analyzeMail('Turno', 'Tu turno en la clínica es el lunes.', NOW, false, NOW)?.date).toBe(day(2026, 11, 21));
  });

  it('fechas en texto, cambio de año y fechas pasadas', () => {
    expect(findDates('el 5 de enero', NOW).map((d) => d.getTime())).toEqual([day(2027, 0, 5)]);
    expect(analyzeMail('Pago', 'El pago se hizo el 10/12.', NOW, false, NOW)).toBeNull();
  });

  it('una pregunta de una persona cuenta como pedido; la de un sistema no', () => {
    expect(analyzeMail('Duda', '¿Me puedes mandar el informe del gato Milo?', NOW, false, NOW)?.kind).toBe('Pedido');
    expect(analyzeMail('Duda', '¿Me puedes mandar el informe del gato Milo?', NOW, true, NOW)).toBeNull();
  });

  it('ignora lo citado de correos anteriores y los avisos automáticos', () => {
    expect(cleanBody('Gracias!\nEl lun, 14 dic 2026 a las 10:00, Clínica escribió:\n> vence mañana', false)).toBe('Gracias!');
    expect(analyzeMail('Aviso', 'Por favor no respondas este correo. Vence mañana.', NOW, true, NOW)?.kind).toBe('Plazo');
    expect(analyzeMail('Aviso', 'No respondas este correo, vence mañana', NOW, true, NOW)).toBeNull();
  });

  it('nombre del remitente', () => {
    expect(senderName('"Clínica Los Aromos" <contacto@ejemplo.cl>')).toBe('Clínica Los Aromos');
    expect(senderName('persona@ejemplo.cl')).toBe('persona@ejemplo.cl');
  });
});

describe('pendientes del correo: lectura de Gmail', () => {
  const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  it('decodifica el texto con tildes', () => {
    expect(decodeBase64Url(b64('Reunión el miércoles ñ'))).toBe('Reunión el miércoles ñ');
  });

  it('prefiere text/plain y si no hay usa el HTML como texto', () => {
    const multi = { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64('<p>HTML</p>') } }, { mimeType: 'text/plain', body: { data: b64('Texto') } }] };
    expect(plainBody(multi)).toBe('Texto');
    expect(plainBody({ mimeType: 'text/html', body: { data: b64('<p>Hola&nbsp;<b>Pauli</b></p><style>x{}</style>') } }).replace(/\s+/g, ' ').trim()).toBe('Hola Pauli');
  });

  it('enlace al correo original con la cuenta', () => {
    expect(gmailLink('a@b.cl', 't1')).toBe('https://mail.google.com/mail/?authuser=a%40b.cl#all/t1');
  });
});
