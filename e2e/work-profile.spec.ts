import { expect, test } from '@playwright/test';
import { createAccount, expectToast, menu, tab } from './support';

/**
 * Perfil de trabajo: la misma app sirve para medicina general a domicilio, para clínicas o para ambas.
 * Cambiar el perfil solo muestra u oculta herramientas; no borra datos.
 */
test('forma de trabajar: domicilio, clínicas o ambas', async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await createAccount(page, testInfo);

  // Por defecto (FreelanceVet): en clínicas, con nefrología.
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  await expect(nav.getByRole('link', { name: 'Clínicas' })).toBeVisible();

  // Tutor con dirección, para la visita a domicilio.
  await menu(page, 'Tutores');
  await page.getByRole('link', { name: 'Nuevo' }).click();
  await page.locator('#t-name').fill('Javiera Soto');
  await page.locator('#t-phone').fill('9 5555 1234');
  await page.getByLabel('Calle y número').fill('Los Aromos 123');
  await page.getByRole('button', { name: 'Guardar tutor' }).click();
  await expectToast(page, 'Tutor registrado');
  await page.getByRole('link', { name: 'Registrar paciente' }).click();
  await page.locator('#p-name').fill('Juno');
  await page.getByRole('button', { name: 'Guardar paciente' }).click();
  await expectToast(page, 'Paciente registrado');
  await expect(page.getByLabel('Etapa IRIS')).toBeVisible();

  // Medicina general a domicilio.
  await menu(page, 'Mi forma de trabajar');
  await page.getByRole('radio', { name: /Medicina general/ }).click();
  await expect(page.getByRole('radio', { name: /A domicilio/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expectToast(page, 'Forma de trabajar guardada');
  await expect(nav.getByRole('link', { name: 'Clínicas' })).toHaveCount(0);
  await tab(page, 'Agenda');
  await page.getByRole('link', { name: 'Agendar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Agendar visita' })).toBeVisible();
  await page.getByRole('button', { name: 'Elegir tutor' }).click();
  await page.getByRole('dialog').getByText('Javiera Soto').click();
  await expect(page.getByLabel('Calle y número')).toHaveValue('Los Aromos 123');
  await expect(page.getByLabel('Traslado previo')).toBeVisible();
  await expect(page.getByText('Dónde es la atención')).toHaveCount(0);
  await page.getByRole('textbox', { name: /^Hora/ }).fill('10:00');
  await page.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expectToast(page, 'Visita agendada');
  await expect(page.getByText('Los Aromos 123').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Gasto de traslado' })).toBeVisible();

  // Especialista que atiende en clínicas y a domicilio: la cita pregunta dónde es.
  await menu(page, 'Mi forma de trabajar');
  await page.getByRole('radio', { name: /Especialidad/ }).click();
  await page.getByRole('checkbox', { name: /Cardiología/ }).check();
  await page.getByRole('radio', { name: /En ambas/ }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expectToast(page, 'Forma de trabajar guardada');
  await expect(nav.getByRole('link', { name: 'Clínicas' })).toBeVisible();
  await page.goto('./#/agenda/nueva');
  await expect(page.getByRole('heading', { name: 'Agendar cita' })).toBeVisible();
  const where = page.getByLabel('Dónde es la atención');
  await expect(where).toHaveValue('home');
  await where.selectOption({ label: 'En una clínica' });
  await expect(page.getByLabel('Calle y número')).toHaveCount(0);
  await expect(page.getByText('Aún no registras clínicas')).toBeVisible();

  // Sin nefrología, la etapa IRIS no aparece (el dato no se borra).
  await page.goto('./#/pacientes');
  await page.getByRole('link', { name: /Juno/ }).click();
  await expect(page.getByLabel('Etapa IRIS')).toHaveCount(0);

  expect(pageErrors).toEqual([]);
});
