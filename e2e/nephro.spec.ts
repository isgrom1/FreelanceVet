import { expect, test } from '@playwright/test';
import { createAccount, dialog, expectToast, menu } from './support';

/** Nefrología: la profesional registra la etapa IRIS (la app no la calcula) y la ve en la ficha y en la lista. */
test('etapa IRIS registrada por la profesional', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await menu(page, 'Tutores');
  await page.getByRole('link', { name: 'Nuevo' }).click();
  await page.locator('#t-name').fill('Javiera Soto');
  await page.locator('#t-phone').fill('9 5555 1234');
  await page.getByRole('button', { name: 'Guardar tutor' }).click();
  await expectToast(page, 'Tutor registrado');
  await page.getByRole('link', { name: 'Registrar paciente' }).click();
  await page.locator('#p-name').fill('Juno');
  await page.getByRole('button', { name: 'Guardar paciente' }).click();
  await expectToast(page, 'Paciente registrado');

  await expect(page.getByLabel('Etapa IRIS')).toContainText('Sin etapa IRIS registrada');
  await page.getByRole('button', { name: 'Registrar etapa' }).click();
  const sheet = dialog(page, 'Registrar etapa IRIS');
  await sheet.getByRole('button', { name: 'Guardar etapa' }).click();
  await expect(sheet.getByText('Elige la etapa')).toBeVisible();
  await sheet.getByRole('radio', { name: '3' }).click();
  await sheet.getByLabel('Subetapa por proteinuria').selectOption({ label: 'Proteinúrico' });
  await sheet.getByLabel('Subetapa por presión arterial').selectOption({ label: 'Hipertenso' });
  await sheet.getByRole('button', { name: 'Guardar etapa' }).click();
  await expectToast(page, 'Etapa IRIS guardada');
  await expect(page.getByLabel('Etapa IRIS')).toContainText('IRIS 3 · Proteinúrico · Hipertenso');

  await page.goto('./#/pacientes');
  await page.getByLabel('Filtrar por etapa IRIS').selectOption({ label: 'IRIS 2' });
  await expect(page.getByText('Sin resultados')).toBeVisible();
  await page.getByLabel('Filtrar por etapa IRIS').selectOption({ label: 'IRIS 3' });
  await expect(page.getByRole('link', { name: /Juno/ })).toContainText('IRIS 3');

  expect(pageErrors).toEqual([]);
});
