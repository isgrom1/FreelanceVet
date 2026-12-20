import { expect, test } from '@playwright/test';
import { clickAndDownload, createAccount, dialog, E2E_APP_ID, expectToast, menu, rawIndexedDb, readPdf, shot } from './support';

/**
 * Anestesia: ficha con hitos por hora, temporizador de registros, signos, fármacos (dosis escritas por ella), lista de
 * chequeo, ASA, finalización con adendas, PDF y cobro del mes a la clínica.
 */
test('anestesia: ficha con temporizador, signos, fármacos, PDF y cobro', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install();
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar Anestesia, clínica con monto de anestesia y paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Anestesia/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');
    await page.goto('./#/clinicas/nueva');
    await page.getByLabel('Nombre de la clínica').fill('Clínica Pabellón');
    await page.getByLabel('Calle y número').fill('Av. Siempre Viva 456');
    await page.getByLabel('Monto bruto por atención').fill('20000');
    await page.getByRole('button', { name: 'Agregar otro monto' }).click();
    await page.getByLabel('Nombre del monto 2').fill('Anestesia general');
    await page.getByLabel('Monto bruto 2').fill('60000');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expectToast(page, 'Clínica guardada');
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Nala');
    await page.getByLabel('Clínica Pabellón').check();
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  await test.step('Crear la ficha con el monto de anestesia propuesto', async () => {
    await page.getByRole('button', { name: 'Nueva anestesia' }).click();
    const sheet = dialog(page, 'Nueva anestesia');
    await sheet.getByLabel('Procedimiento (opcional)').fill('Ovariohisterectomía');
    await expect(sheet.getByLabel('Monto que paga la clínica').locator('option:checked')).toHaveText(/^Anestesia general/);
    await sheet.getByRole('button', { name: 'Crear y abrir la ficha' }).click();
    await expect(page).toHaveURL(/#\/anestesias\/[^/]+$/);
    await expect(page.getByText('En curso', { exact: true })).toBeVisible();
  });

  await test.step('Inducción, temporizador y signos', async () => {
    const timer = page.getByRole('timer', { name: 'Próximo registro de signos' });
    await expect(timer).toContainText('El temporizador parte con la inducción');
    await page.getByRole('button', { name: /^Inducción/ }).click();
    await expect(page.getByRole('button', { name: /^Inducción\s*\d{2}:\d{2}$/ })).toBeVisible();
    await expect(timer).toContainText(/Próximo registro en [45]:\d{2}/);
    await page.clock.fastForward('05:05');
    await expect(timer).toContainText('Toca registrar los signos');

    await page.getByRole('button', { name: 'Registrar signos' }).click();
    let sheet = dialog(page, 'Registrar signos');
    for (const l of ['Frecuencia cardiaca', 'SpO₂', 'Presión sistólica']) await expect(sheet.getByLabel(l)).toHaveValue('');
    await sheet.getByRole('button', { name: 'Guardar registro' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Escribe al menos un valor o una observación.');
    await sheet.getByLabel('Frecuencia cardiaca').fill('110');
    await sheet.getByLabel('SpO₂').fill('98');
    await sheet.getByLabel('Presión sistólica').fill('120');
    await sheet.getByRole('button', { name: 'Guardar registro' }).click();
    await expectToast(page, 'Signos registrados');
    await expect(timer).toContainText(/Próximo registro en/);

    await page.clock.fastForward('05:00');
    await page.getByRole('button', { name: 'Registrar signos' }).click();
    sheet = dialog(page, 'Registrar signos');
    await sheet.getByLabel('Frecuencia cardiaca').fill('96');
    await sheet.getByLabel('SpO₂').fill('99');
    await sheet.getByLabel('Presión sistólica').fill('105');
    await sheet.getByLabel('Temperatura').fill('37,4');
    await sheet.getByRole('button', { name: 'Guardar registro' }).click();
    await expectToast(page, 'Signos registrados');
    await expect(page.getByText(/2 registros/)).toBeVisible();
    await expect(page.getByRole('img', { name: /Gráfico de monitoreo: 2 registros/ })).toBeVisible();
  });

  await test.step('Fármaco, ASA, chequeo y recuperación', async () => {
    await page.getByRole('button', { name: 'Agregar fármaco' }).click();
    const sheet = dialog(page, 'Agregar fármaco');
    await expect(sheet.getByLabel('Dosis administrada')).toHaveValue('');
    await sheet.getByLabel('Fármaco').fill('Propofol');
    await sheet.getByLabel('Dosis administrada').fill('40 mg');
    await sheet.getByLabel('Vía').selectOption('IV');
    await sheet.getByRole('button', { name: 'Guardar fármaco' }).click();
    await expectToast(page, 'Fármaco registrado');
    await expect(page.getByText('Propofol')).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Clasificación ASA' }).getByRole('radio', { name: '2' }).click();
    await page.getByLabel('Consentimiento del tutor firmado').check();
    await page.getByLabel('Vía venosa permeable').check();
    await expect(page.getByText('2 de 12 revisados.')).toBeVisible();
    await page.getByRole('button', { name: /^Extubación/ }).click();
    await page.getByRole('textbox', { name: 'Recuperación' }).fill('Recuperación tranquila, extubada sin complicaciones.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await shot(page, testInfo, 'anestesia-ficha');
  });

  await test.step('Finalizar, adenda y PDF', async () => {
    await page.getByRole('button', { name: 'Finalizar ficha' }).click();
    await dialog(page, 'Finalizar la ficha').getByRole('button', { name: 'Finalizar' }).click();
    await expectToast(page, 'Ficha finalizada');
    await expect(page.getByText('Finalizada', { exact: true })).toBeVisible();
    await expect(page.getByText('ASA 2', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Agregar adenda' }).click();
    const ad = dialog(page, 'Agregar adenda');
    await ad.getByLabel('Texto de la adenda').fill('Se agrega: dolor controlado al alta.');
    await ad.getByRole('button', { name: 'Agregar' }).click();
    await expectToast(page, 'Adenda agregada');

    await page.getByRole('button', { name: 'Ficha en PDF' }).click();
    const ready = dialog(page, 'Documento listo');
    const file = await clickAndDownload(page, ready.getByRole('button', { name: 'Descargar' }), testInfo);
    expect(file.name).toMatch(/^anestesia-Nala-\d{4}-\d{2}-\d{2}\.pdf$/);
    const doc = await readPdf(file.bytes);
    for (const s of ['Ficha de anestesia', 'Ovariohisterectomía', 'Nala', 'Clínica Pabellón', 'Propofol', '40 mg', 'ASA 2', 'Inducción', 'Extubación', '37,4', 'Se agrega: dolor controlado al alta.']) expect(doc.text).toContain(s);
  });

  await test.step('Cobro del mes y lista de anestesias', async () => {
    await page.goto('./#/clinicas');
    await page.getByRole('link', { name: /Clínica Pabellón/ }).click();
    await expect(page.getByText(/1 anestesia\b/)).toBeVisible();
    await expect(page.getByTestId('month-fees')).toContainText('Anestesia general (1 ×');
    await expect(page.getByTestId('month-fees')).toContainText('60.000');
    await menu(page, 'Anestesias');
    await expect(page.getByRole('link', { name: /Nala · Ovariohisterectomía/ })).toBeVisible();
  });

  expect(await rawIndexedDb(page)).not.toContain('Propofol');
  expect(errors).toEqual([]);
});
