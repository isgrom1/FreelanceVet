import { expect, test } from '@playwright/test';
import { createAccount, dialog, E2E_APP_ID, expectToast, menu, shot } from './support';

/** Odontología (odontograma), Comportamiento (diario de incidentes) y Exóticos (registro de manejo). */
test('odontología, comportamiento y exóticos', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar las tres especialidades y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    for (const s of [/Odontología/, /Comportamiento/, /Exóticos/]) await page.getByRole('checkbox', { name: s }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Rocky');
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  await test.step('Odontograma: marcar piezas y el siguiente parte vacío', async () => {
    await page.getByRole('button', { name: 'Nuevo odontograma' }).click();
    await expect(page).toHaveURL(/#\/odontologia\//);
    await expect(page.getByRole('radio', { name: 'Perro (42)' })).toBeChecked();
    await page.getByRole('button', { name: 'Pieza 108', exact: true }).click();
    const sheet = dialog(page, 'Pieza 108 · Premolar 4');
    await sheet.getByRole('button', { name: 'Fractura' }).click();
    await sheet.getByRole('radiogroup', { name: 'Estadio periodontal' }).getByRole('radio', { name: '2' }).click();
    await sheet.getByRole('button', { name: 'Listo' }).click();
    await expect(page.getByRole('button', { name: 'Pieza 108: Fractura · periodontal 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Pieza 409', exact: true }).click();
    await dialog(page, 'Pieza 409 · Molar 1').getByRole('button', { name: 'Ausente' }).click();
    await dialog(page, 'Pieza 409 · Molar 1').getByRole('button', { name: 'Listo' }).click();
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await shot(page, testInfo, 'odontograma');
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(page.getByText('2 piezas con hallazgos · ausente: 1 · fractura: 1')).toBeVisible();
    await page.getByRole('button', { name: 'Nuevo odontograma' }).click();
    await expect(page.getByText('Solo como referencia: este odontograma parte vacío.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pieza 108', exact: true })).toBeVisible();
    await expect(page.getByText('Ninguna marcada.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Atrás' }).click();
  });

  const incident = async (trigger: string) => {
    await page.getByRole('button', { name: 'Registrar incidente' }).click();
    const sheet = dialog(page, 'Registrar incidente');
    await sheet.getByRole('button', { name: 'Agresión' }).click();
    await sheet.getByRole('radio', { name: 'El tutor' }).click();
    await sheet.getByRole('radio', { name: 'Moderada' }).click();
    await sheet.getByRole('group', { name: 'Desencadenantes' }).getByRole('button', { name: 'Visitas' }).click();
    await sheet.getByLabel('Otros desencadenantes').fill(trigger);
    await sheet.getByRole('button', { name: 'Guardar incidente' }).click();
    await expectToast(page, 'Incidente registrado');
  };

  await test.step('Incidentes de comportamiento', async () => {
    await page.getByRole('button', { name: 'Registrar incidente' }).click();
    const sheet = dialog(page, 'Registrar incidente');
    await sheet.getByRole('button', { name: 'Guardar incidente' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Indica qué pasó.');
    await sheet.getByRole('button', { name: 'Cerrar' }).click();
    await incident('Timbre');
    await incident('Ruidos');
    const sum = page.getByRole('group', { name: 'Resumen de comportamiento' });
    await expect(sum).toContainText('2 incidentes');
    await expect(sum).toContainText('Visitas (2)');
  });

  const log = async (min: string, max: string, hum: string) => {
    await page.getByRole('button', { name: 'Nuevo registro' }).click();
    const sheet = dialog(page, 'Registro de manejo');
    await sheet.getByLabel('Temperatura mínima').fill(min);
    await sheet.getByLabel('Temperatura máxima').fill(max);
    await sheet.getByLabel('Humedad').fill(hum);
    await sheet.getByRole('button', { name: 'Guardar registro' }).click();
  };

  await test.step('Registro de manejo', async () => {
    await log('32', '25', '60');
    await expect(dialog(page, 'Registro de manejo').getByRole('alert')).toHaveText('La mínima no puede ser mayor que la máxima.');
    await dialog(page, 'Registro de manejo').getByLabel('Temperatura mínima').fill('22');
    await dialog(page, 'Registro de manejo').getByRole('button', { name: 'Guardar registro' }).click();
    await expectToast(page, 'Registro guardado');
    await log('24', '32,5', '55');
    await expectToast(page, 'Registro guardado');
    await expect(page.getByText('24–32,5 °C · humedad 55 %')).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de Temperatura máxima del terrario/ })).toBeVisible();
    await shot(page, testInfo, 'comportamiento-exoticos');
  });

  expect(errors).toEqual([]);
});
