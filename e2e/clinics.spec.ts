import { expect, test, type Page } from '@playwright/test';
import { createAccount, expectToast, menu, shot, tab, todaySantiago } from './support';

/**
 * Clínicas: fichas con ubicación y monto por atención, pacientes por clínica, visitas del día con orden sugerido,
 * distancias, cambio manual del orden, ruta para Google Maps y cobro del mes.
 * Los mosaicos del mapa y la búsqueda de direcciones (OpenStreetMap) se bloquean en la prueba: todo lo demás se
 * calcula en el dispositivo.
 */

const HOME = '-33.4500, -70.6000';
const CLINICS = [
  { name: 'Clínica Cerca', coords: '-33.4500, -70.5800' },
  { name: 'Clínica Media', coords: '-33.4500, -70.5500' },
  { name: 'Clínica Lejos', coords: '-33.4500, -70.5000' },
];

async function addClinic(page: Page, c: (typeof CLINICS)[number], fee?: string) {
  await page.goto('./#/clinicas/nueva');
  await page.getByLabel('Nombre de la clínica').fill(c.name);
  await page.getByLabel('Calle y número').fill('Av. Siempre Viva 123');
  await page.getByLabel('Pegar coordenadas o enlace de Google Maps').fill(c.coords);
  await expect(page.getByText(/Ubicación guardada/)).toBeVisible();
  await page.getByLabel('Lunes').check();
  if (fee) await page.getByLabel('Monto bruto por atención').fill(fee);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expectToast(page, 'Clínica guardada');
  await expect(page.getByRole('heading', { level: 1, name: c.name })).toBeVisible();
}

async function addVisit(page: Page, clinic: string, start?: string) {
  await page.goto(`./#/ruta/visita/nueva?fecha=${todaySantiago()}`);
  await page.getByRole('combobox', { name: /^Clínica/ }).selectOption({ label: clinic });
  if (start) await page.getByLabel('Hora comprometida').fill(start);
  await page.getByLabel('Duración (minutos)').fill('60');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expectToast(page, 'Visita guardada');
  await expect(page.getByRole('heading', { level: 1, name: 'Ruta del día' })).toBeVisible();
}

const stopNames = (page: Page) => page.locator('ol li').getByRole('link').allInnerTexts();

test('clínicas, pacientes por clínica, ruta del día y cobro del mes', async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route(/openstreetmap\.org/, (r) => r.abort());
  await createAccount(page, undefined, 'clinicas');

  await test.step('Casa como punto de partida', async () => {
    await menu(page, /Punto de partida y rutas/);
    await page.getByLabel('Calle y número').fill('Mi casa 1');
    await page.getByLabel('Pegar coordenadas o enlace de Google Maps').fill(HOME);
    await expect(page.getByText(/Ubicación guardada/)).toBeVisible();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expectToast(page, 'Guardado');
  });

  await test.step('Tres clínicas con ubicación', async () => {
    await addClinic(page, CLINICS[0], '25000');
    await addClinic(page, CLINICS[1]);
    await addClinic(page, CLINICS[2]);
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Clínicas' }).click();
    for (const c of CLINICS) await expect(page.getByRole('link', { name: new RegExp(c.name) })).toBeVisible();
    await shot(page, testInfo, 'clinicas-lista');
  });

  await test.step('Paciente asociado a una clínica y filtro por clínica', async () => {
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Pamela Ruiz');
    await page.locator('#t-phone').fill('9 6543 2109');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Rocco');
    await page.getByLabel('Clínica Cerca').check();
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
    await expect(page.getByLabel('Clínicas del paciente')).toContainText('Clínica Cerca');

    await page.goto('./#/pacientes');
    await page.getByLabel('Filtrar por clínica').selectOption({ label: 'Clínica Media' });
    await expect(page.getByText('Sin resultados')).toBeVisible();
    await page.getByLabel('Filtrar por clínica').selectOption({ label: 'Clínica Cerca' });
    await expect(page.getByRole('link', { name: /Rocco/ })).toBeVisible();
  });

  await test.step('Atención en la clínica y cobro del mes', async () => {
    await page.getByRole('link', { name: /Rocco/ }).click();
    await page.getByRole('link', { name: 'Consulta', exact: true }).click();
    await expect(page.getByLabel('Clínica', { exact: true })).toHaveValue(/.+/);
    await expect(page.getByLabel('Clínica', { exact: true }).locator('option:checked')).toHaveText('Clínica Cerca');
    await page.getByRole('button', { name: 'Comenzar consulta' }).click();
    await expect(page).toHaveURL(/#\/consultas\//);
    await page.goto('./#/clinicas');
    await page.getByRole('link', { name: /Clínica Cerca/ }).click();
    await expect(page.getByText(/1 consulta en borrador/)).toBeVisible();
    await expect(page.getByTestId('month-fees')).toContainText('Bruto (0 ×');
    await page.getByRole('radio', { name: /Atenciones \(1\)/ }).click();
    await expect(page.getByRole('link', { name: /Rocco/ })).toBeVisible();
  });

  await test.step('Varios montos en una misma clínica', async () => {
    await page.goto('./#/clinicas');
    await page.getByRole('link', { name: /Clínica Cerca/ }).click();
    await page.goto(page.url().replace(/#\/clinicas\/([^/?]+).*$/, '#/clinicas/$1/editar'));
    await page.getByRole('button', { name: 'Agregar otro monto' }).click();
    await page.getByLabel('Nombre del monto 2').fill('Anestesia');
    await page.getByLabel('Monto bruto 2').fill('60000');
    await expect(page.getByLabel('Nombre del monto habitual')).toHaveValue('Atención');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expectToast(page, 'Clínica guardada');
    await tab(page, 'Pacientes');
    await page.getByRole('link', { name: /Rocco/ }).click();
    await page.getByRole('link', { name: 'Consulta', exact: true }).click();
    const rate = page.getByLabel('Monto que paga la clínica');
    await expect(rate.locator('option:checked')).toHaveText(/^Atención · \$\s?25\.000$/);
    await rate.selectOption({ index: 1 });
    await expect(rate.locator('option:checked')).toHaveText(/^Anestesia · /);
    await shot(page, testInfo, 'monto-de-la-clinica');
  });

  await test.step('Cita en la clínica del paciente', async () => {
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: /Pamela Ruiz/ }).click();
    await page.getByRole('link', { name: 'Agendar cita' }).click();
    await page.getByRole('checkbox', { name: /Rocco/ }).check();
    await expect(page.getByLabel('Clínica de la cita').locator('option:checked')).toHaveText('Clínica Cerca');
    await expect(page.getByLabel('Calle y número')).toHaveCount(0);
    await page.locator('input[type="time"]').fill('11:00');
    await page.getByRole('button', { name: 'Agendar', exact: true }).click();
    await expectToast(page, 'Cita agendada');
    await expect(page.getByRole('link', { name: 'Clínica Cerca' })).toBeVisible();
    await expect(page.getByText(/traslado/i)).toHaveCount(0);
  });

  await test.step('Ruta del día: orden sugerido, cambio manual y Google Maps', async () => {
    await addVisit(page, 'Clínica Lejos');
    await addVisit(page, 'Clínica Cerca');
    await addVisit(page, 'Clínica Media');
    await expect(page.getByRole('heading', { level: 1, name: 'Ruta del día' })).toBeVisible();
    await expect.poll(() => stopNames(page)).toEqual(['Clínica Cerca', 'Clínica Media', 'Clínica Lejos']);
    const kmSuggested = await page.getByTestId('route-km').innerText();
    expect(kmSuggested).toMatch(/km$/);
    const href = await page.getByRole('link', { name: /Abrir ruta en Google Maps/ }).getAttribute('href');
    const u = new URL(href!);
    expect(u.searchParams.get('origin')).toBe('-33.450000,-70.600000');
    expect(u.searchParams.get('waypoints')?.split('|')).toHaveLength(3);
    await shot(page, testInfo, 'ruta-sugerida');

    await page.getByRole('button', { name: 'Bajar Clínica Cerca' }).click();
    await expect.poll(() => stopNames(page)).toEqual(['Clínica Media', 'Clínica Cerca', 'Clínica Lejos']);
    await expect(page.getByRole('heading', { name: 'Orden elegido por ti' })).toBeVisible();
    await expect(page.getByTestId('route-km')).not.toHaveText(kmSuggested);
    await page.getByRole('button', { name: 'Usar el orden sugerido' }).click();
    await expect.poll(() => stopNames(page)).toEqual(['Clínica Cerca', 'Clínica Media', 'Clínica Lejos']);
  });

  await test.step('Una hora comprometida cambia el orden', async () => {
    await page.locator('ol li').getByRole('link', { name: 'Clínica Lejos' }).click();
    await page.getByLabel('Hora comprometida').fill('08:30');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expectToast(page, 'Visita guardada');
    await expect.poll(() => stopNames(page)).toEqual(['Clínica Lejos', 'Clínica Media', 'Clínica Cerca']);
    await expect(page.getByText(/Atraso/)).toHaveCount(0);
  });

  await test.step('Inicio muestra la ruta de hoy', async () => {
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Inicio' }).click();
    await expect(page.getByRole('region', { name: /Ruta de hoy \(3\)/ })).toBeVisible();
    await shot(page, testInfo, 'inicio-ruta');
  });

  expect(pageErrors).toEqual([]);
});
