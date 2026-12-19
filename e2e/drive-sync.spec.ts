import { expect, test, type BrowserContext, type Route } from '@playwright/test';
import { createAccount, expectToast, menu, PASS, tab, unlock } from './support';

/**
 * Sincronización cifrada con Google Drive entre dos dispositivos, con Google simulado (autorización y API de Drive).
 * Solo corre si la app se compiló con un ID de cliente de Google (VITE_GOOGLE_CLIENT_ID); si no, se omite.
 */
interface FakeFile {
  name: string;
  data: Buffer;
  version: number;
  appProperties: Record<string, string>;
}

function fakeGoogle() {
  const files = new Map<string, FakeFile>();
  let n = 0;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const uploads: string[] = [];

  async function drive(route: Route) {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const path = url.pathname;
    if (path === '/drive/v3/about') return json(route, { user: { emailAddress: 'nefrologia@example.com' } });
    if (path === '/drive/v3/files' && req.method() === 'GET') {
      const value = /value='(\w+)'/.exec(url.searchParams.get('q') ?? '')?.[1];
      return json(route, { files: [...files].filter(([, f]) => f.appProperties.freelancevet === value).map(([id, f]) => ({ id, version: String(f.version) })) });
    }
    if (path === '/drive/v3/files' && req.method() === 'POST') {
      const meta = req.postDataJSON() as { name: string; appProperties: Record<string, string> };
      const id = `id${++n}`;
      files.set(id, { name: meta.name, data: Buffer.alloc(0), version: 1, appProperties: meta.appProperties });
      return json(route, { id });
    }
    if (path === '/upload/drive/v3/files' && req.method() === 'POST') {
      const boundary = /boundary=(\S+)/.exec(req.headers()['content-type'] ?? '')![1];
      const buf = req.postDataBuffer()!;
      const sep = Buffer.from(`\r\n--${boundary}\r\n`);
      const metaStart = buf.indexOf('\r\n\r\n') + 4;
      const metaEnd = buf.indexOf(sep);
      const meta = JSON.parse(buf.subarray(metaStart, metaEnd).toString('utf8')) as { name: string; appProperties: Record<string, string> };
      const dataStart = buf.indexOf('\r\n\r\n', metaEnd + sep.length) + 4;
      const dataEnd = buf.lastIndexOf(Buffer.from(`\r\n--${boundary}--`));
      const id = `id${++n}`;
      files.set(id, { name: meta.name, data: Buffer.from(buf.subarray(dataStart, dataEnd)), version: 1, appProperties: meta.appProperties });
      uploads.push(meta.name);
      return json(route, { id, version: '1' });
    }
    const m = /^\/(upload\/)?drive\/v3\/files\/([^/]+)$/.exec(path);
    const f = m && files.get(m[2]);
    if (!m || !f) return json(route, { error: 'notFound' }, 404);
    if (req.method() === 'PATCH') {
      f.data = req.postDataBuffer()!;
      f.version++;
      return json(route, { id: m[2], version: String(f.version) });
    }
    if (url.searchParams.get('alt') === 'media') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/octet-stream' }, body: f.data });
    return json(route, { version: String(f.version), trashed: false });
  }

  /** La página de Google devuelve de inmediato a la app con un permiso de prueba. */
  async function accounts(route: Route) {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(url.searchParams.get('response_type')).toBe('token');
    const back = `${url.searchParams.get('redirect_uri')}#access_token=token-de-prueba&token_type=Bearer&expires_in=3599&state=${url.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { location: back } });
  }

  return {
    files,
    uploads,
    async attach(context: BrowserContext) {
      await context.route('https://www.googleapis.com/**', drive);
      await context.route('https://accounts.google.com/**', accounts);
    },
  };
}

test('sincronización cifrada entre dos dispositivos con Google Drive', async ({ browser }, testInfo) => {
  const google = fakeGoogle();
  const device = testInfo.project.use;
  const ctxA = await browser.newContext({ ...device });
  await google.attach(ctxA);
  const a = await ctxA.newPage();
  const errors: string[] = [];
  a.on('pageerror', (e) => errors.push(e.message));
  await createAccount(a);

  await tab(a, 'Más');
  const entry = a.getByRole('link', { name: /Sincronización con Google Drive/ });
  test.skip((await entry.count()) === 0, 'Compilación sin ID de cliente de Google');

  // Dispositivo A: un tutor y conexión con Drive.
  await menu(a, 'Tutores');
  await a.getByRole('link', { name: 'Nuevo' }).click();
  await a.locator('#t-name').fill('Paula Rivas');
  await a.locator('#t-phone').fill('9 5555 1234');
  await a.getByRole('button', { name: 'Guardar tutor' }).click();
  await expectToast(a, 'Tutor registrado');

  await a.goto('./#/ajustes/sincronizacion');
  await a.getByRole('button', { name: 'Conectar con Google Drive' }).click();
  await unlock(a);
  await expect(a.getByRole('status').filter({ hasText: 'Sincronización activada' })).toContainText('Última sincronización');
  await expect(a.getByRole('status').filter({ hasText: 'Sincronización activada' })).toContainText('nefrologia@example.com');
  const syncFile = [...google.files.values()].find((f) => f.appProperties.freelancevet === 'sync')!;
  expect(syncFile.data.length).toBeGreaterThan(0);
  expect(syncFile.data.includes('Paula')).toBe(false);

  // Dispositivo B: nuevo, trae los datos desde Drive con la contraseña.
  const ctxB = await browser.newContext({ ...device });
  await google.attach(ctxB);
  const b = await ctxB.newPage();
  b.on('pageerror', (e) => errors.push(e.message));
  await b.goto('./');
  await b.getByRole('button', { name: 'Restaurar desde un respaldo' }).click();
  await b.getByRole('button', { name: 'Traer desde Google Drive' }).click();
  await expect(b.getByText('Datos en Google Drive')).toBeVisible();
  await b.getByLabel('Contraseña de tu cuenta').fill(PASS);
  await b.getByRole('button', { name: 'Restaurar' }).click();
  await expectToast(b, /Datos traídos desde Google Drive/);
  await menu(b, 'Tutores');
  await expect(b.getByRole('link', { name: /Paula Rivas/ })).toBeVisible();

  await b.getByRole('link', { name: 'Nuevo' }).click();
  await b.locator('#t-name').fill('Javiera Soto');
  await b.locator('#t-phone').fill('9 4444 1234');
  await b.getByRole('button', { name: 'Guardar tutor' }).click();
  await expectToast(b, 'Tutor registrado');
  await b.goto('./#/ajustes/sincronizacion');
  await b.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect.poll(() => syncFile.version).toBeGreaterThan(1);

  // A recibe lo de B.
  await a.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await menu(a, 'Tutores');
  await expect(a.getByRole('link', { name: /Javiera Soto/ })).toBeVisible();

  // Al volver a abrir la app sin permiso vigente, pasa por Google en silencio y vuelve al inicio.
  const before = syncFile.version;
  await a.getByRole('link', { name: 'Nuevo' }).click();
  await a.locator('#t-name').fill('Rosa Díaz');
  await a.locator('#t-phone').fill('9 3333 1234');
  await a.getByRole('button', { name: 'Guardar tutor' }).click();
  await expectToast(a, 'Tutor registrado');
  await a.evaluate(() => sessionStorage.clear());
  await a.reload();
  await expect(a).toHaveURL(/#\/$/);
  await unlock(a);
  await expect(a.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  await expect.poll(() => syncFile.version, { timeout: 20_000 }).toBeGreaterThan(before);

  expect(errors).toEqual([]);
  await ctxA.close();
  await ctxB.close();
});
