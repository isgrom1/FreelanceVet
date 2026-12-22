import { expect, test } from '@playwright/test';
import { clickAndDownload, createAccount, dialog, E2E_APP_ID, expectToast, menu, rawIndexedDb, readPdf, shot } from './support';

/**
 * Imagenología: estudio con plantilla por órgano, frases frecuentes, medidas, imagen, finalización con adendas,
 * comparación con el estudio anterior, PDF y cobro del mes a la clínica que derivó.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQiAolCTGMahjVMHw1AAAhV9cBdrVo6wAAAABJRU5ErkJggg==',
  'base64',
);
const FINDING = 'Pérdida leve de la diferenciación corticomedular.';

test('imagenología: informe por plantilla, adendas, comparación, PDF y cobro', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar la especialidad y registrar clínica con monto por ecografía', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Imagenología/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');

    await page.goto('./#/clinicas/nueva');
    await page.getByLabel('Nombre de la clínica').fill('Clínica Imagen');
    await page.getByLabel('Calle y número').fill('Av. Siempre Viva 123');
    await page.getByLabel('Monto bruto por atención').fill('20000');
    await page.getByRole('button', { name: 'Agregar otro monto' }).click();
    await page.getByLabel('Nombre del monto 2').fill('Ecografía abdominal');
    await page.getByLabel('Monto bruto 2').fill('35000');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expectToast(page, 'Clínica guardada');

    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Kiara');
    await page.getByLabel('Clínica Imagen').check();
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  const newStudy = async () => {
    await page.getByRole('button', { name: 'Nuevo estudio' }).click();
    const sheet = dialog(page, 'Nuevo estudio de imagen');
    await expect(sheet.getByRole('radio', { name: 'Ecografía abdominal' })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByLabel('Clínica que deriva').locator('option:checked')).toHaveText('Clínica Imagen');
    await expect(sheet.getByLabel('Monto que paga la clínica').locator('option:checked')).toHaveText(/^Ecografía abdominal/);
    await sheet.getByRole('button', { name: 'Crear y abrir el informe' }).click();
    await expect(page).toHaveURL(/#\/estudios\/[^/]+$/);
  };

  const finalize = async () => {
    await page.getByRole('button', { name: 'Finalizar informe' }).click();
    await dialog(page, 'Finalizar el informe').getByRole('button', { name: /^Finalizar/ }).click();
    await expectToast(page, 'Informe finalizado');
    await expect(page.getByText('Entregado', { exact: true })).toBeVisible();
  };

  await test.step('Primer estudio: hallazgos, frase frecuente, medida, imagen y finalización', async () => {
    await newStudy();
    await expect(page.getByText('Clínica que deriva: Clínica Imagen')).toBeVisible();
    await page.getByLabel('Riñón izquierdo', { exact: true }).fill(FINDING);
    const kidney = page.getByLabel('Riñón izquierdo', { exact: true }).locator('xpath=ancestor::div[contains(@class,"space-y-2")][1]');
    await kidney.getByRole('button', { name: 'Guardar este texto como frase frecuente' }).click();
    await expectToast(page, 'Frase guardada para esta sección');
    await page.getByLabel('Riñón izquierdo, longitud').fill('4,1');
    await page.getByTestId('attachment-input').setInputFiles({ name: 'captura.png', mimeType: 'image/png', buffer: PNG });
    await expectToast(page, 'Archivo guardado');
    await page.getByRole('textbox', { name: /^Conclusión/ }).fill('Cambios compatibles con nefropatía crónica.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await shot(page, testInfo, 'imagen-borrador');
    await finalize();
    // Bloqueado: ya no se edita; las correcciones van como adenda.
    await expect(page.getByRole('textbox', { name: /^Conclusión/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Agregar adenda' }).click();
    const add = dialog(page, 'Agregar adenda');
    await add.getByLabel('Texto de la adenda').fill('Se revisó el bazo: sin cambios.');
    await add.getByRole('button', { name: 'Agregar' }).click();
    await expectToast(page, 'Adenda agregada');
    await expect(page.getByText('Se revisó el bazo: sin cambios.')).toBeVisible();
  });

  await test.step('Segundo estudio con la frase guardada y comparación con el anterior', async () => {
    await page.goto('./#/pacientes');
    await page.getByRole('link', { name: /Kiara/ }).click();
    await newStudy();
    await page.getByRole('button', { name: `+ ${FINDING}` }).click();
    await expect(page.getByLabel('Riñón izquierdo', { exact: true })).toHaveValue(FINDING);
    await page.getByLabel('Riñón izquierdo, longitud').fill('4,6');
    await page.getByRole('textbox', { name: /^Conclusión/ }).fill('Leve progresión.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await finalize();
    await expect(page.getByText('Evolución de las medidas')).toBeVisible();
    await page.getByRole('link', { name: /Comparar con el anterior/ }).click();
    await expect(page.getByRole('row', { name: /Riñón izquierdo, longitud/ })).toContainText('+0,5 (+12 %)');
    await shot(page, testInfo, 'imagen-comparar');
    await page.goBack();
  });

  await test.step('Informe en PDF', async () => {
    await page.getByRole('button', { name: 'Informe en PDF' }).click();
    const ready = dialog(page, 'Documento listo');
    const file = await clickAndDownload(page, ready.getByRole('button', { name: 'Descargar' }), testInfo);
    expect(file.name).toMatch(/^informe-IM-0002-Ecografia_abdominal-Kiara-\d{4}-\d{2}-\d{2}\.pdf$/i);
    const doc = await readPdf(file.bytes);
    for (const s of ['Ecografía abdominal', 'Kiara', 'Clínica Imagen', FINDING, '4,6 cm', '4,1 cm', 'Leve progresión.']) expect(doc.text).toContain(s);
  });

  await test.step('Cobro del mes de la clínica y lista de estudios', async () => {
    await page.goto('./#/clinicas');
    await page.getByRole('link', { name: /Clínica Imagen/ }).click();
    await expect(page.getByText(/2 estudios informados/)).toBeVisible();
    await expect(page.getByTestId('month-fees')).toContainText('Ecografía abdominal (2 ×');
    await expect(page.getByTestId('month-fees')).toContainText('70.000');
    await menu(page, 'Estudios de imagen');
    await page.getByRole('button', { name: /^Todos/ }).click();
    await expect(page.getByRole('link', { name: /Kiara · Ecografía abdominal/ })).toHaveCount(2);
  });

  // Todo queda cifrado en el dispositivo.
  expect(await rawIndexedDb(page)).not.toContain('corticomedular');
  expect(errors).toEqual([]);
});
