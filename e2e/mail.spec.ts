import { expect, test, type Route } from '@playwright/test';
import { createAccount, E2E_APP_ID, rawIndexedDb, tab, unlock } from './support';

/**
 * Pendientes del correo (prueba) con Google simulado: autorización con el permiso de solo lectura de Gmail y la API
 * de Gmail. Comprueba que no se piden otros permisos, que no se toca el permiso de Drive y que nada del correo queda
 * guardado en el dispositivo.
 */
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const MESSAGES = [
  {
    id: 'm1',
    threadId: 't1',
    from: '"Clínica Los Aromos" <contacto@aromos.example>',
    subject: 'Turnos de enero',
    body: 'Hola, te confirmo el turno de mañana en la clínica. Saludos.',
  },
  { id: 'm2', threadId: 't2', from: 'Banco <no-reply@banco.example>', subject: 'Ofertas', body: 'Paga antes del viernes.', unsubscribe: true },
  { id: 'm3', threadId: 't3', from: 'Javiera Soto <javiera@ejemplo.example>', subject: 'Saludos de fin de año', body: 'Gracias por todo este año.' },
];

test('pendientes del correo: solo lectura, en el dispositivo y sin guardar nada', async ({ page }) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const scopes: string[] = [];
  const methods = new Set<string>();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const json = (route: Route, body: unknown) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  await page.context().route('https://accounts.google.com/**', (route) => {
    const url = new URL(route.request().url());
    scopes.push(url.searchParams.get('scope') ?? '');
    const back = `${url.searchParams.get('redirect_uri')}#access_token=token-correo&token_type=Bearer&expires_in=3599&state=${url.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { location: back } });
  });
  await page.context().route('https://www.googleapis.com/**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    methods.add(req.method());
    expect(req.headers().authorization).toBe('Bearer token-correo');
    const url = new URL(req.url());
    if (url.pathname === '/gmail/v1/users/me/profile') return json(route, { emailAddress: 'pauli@example.com' });
    if (url.pathname === '/gmail/v1/users/me/messages') {
      expect(url.searchParams.get('q')).toContain('in:inbox');
      return json(route, { messages: MESSAGES.map((m) => ({ id: m.id, threadId: m.threadId })) });
    }
    const m = MESSAGES.find((x) => url.pathname === `/gmail/v1/users/me/messages/${x.id}`);
    if (!m) return route.fulfill({ status: 404, headers: cors });
    const headers = [
      { name: 'From', value: m.from },
      { name: 'Subject', value: m.subject },
      ...(m.unsubscribe ? [{ name: 'List-Unsubscribe', value: '<mailto:baja@banco.example>' }] : []),
    ];
    return json(route, { id: m.id, threadId: m.threadId, internalDate: String(Date.now() - 60_000), payload: { mimeType: 'text/plain', headers, body: { data: b64(m.body) } } });
  });

  await createAccount(page);
  await tab(page, 'Más');
  await page.getByRole('link', { name: /Pendientes del correo/ }).click();
  await expect(page.getByText('Solo lee:')).toBeVisible();
  await page.getByRole('button', { name: 'Conectar Gmail y revisar' }).click();
  await unlock(page);

  await expect(page).toHaveURL(/#\/correo$/);
  await expect(page.getByText('Cuenta: pauli@example.com')).toBeVisible();
  const upcoming = page.locator('section').filter({ hasText: 'Próximos 7 días' });
  await expect(upcoming.getByRole('link', { name: /Turnos de enero/ })).toHaveAttribute('href', /mail\.google\.com\/mail\/\?authuser=pauli%40example\.com#all\/t1/);
  await expect(upcoming).toContainText(/Clínica Los Aromos · Agenda · fecha: Mañana/);
  await expect(page.getByText('«Hola, te confirmo el turno de mañana en la clínica.»')).toBeVisible();
  await expect(page.getByText('Otros correos de personas (1)')).toBeVisible();
  await expect(page.getByRole('link', { name: /Saludos de fin de año/ })).toBeVisible();
  await expect(page.getByText('Ofertas')).toHaveCount(0);

  // Solo se pidió el permiso de lectura de Gmail, solo se leyó (GET) y el permiso de Drive no se tocó.
  expect(scopes).toEqual(['https://www.googleapis.com/auth/gmail.readonly']);
  expect([...methods]).toEqual(['GET']);
  expect(await page.evaluate((id) => sessionStorage.getItem(`${id}-drive-token`), E2E_APP_ID)).toBeNull();

  // Nada del correo queda guardado en el dispositivo.
  const raw = await rawIndexedDb(page);
  for (const text of ['Turnos de enero', 'Aromos', 'pauli@example.com', 'Saludos de fin']) expect(raw).not.toContain(text);
  const local = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(local).not.toContain('Turnos');

  expect(errors).toEqual([]);
});
