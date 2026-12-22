import { expect, test } from '@playwright/test';
import { clickAndDownload, createAccount, dialog, E2E_APP_ID, expectToast, menu, readPdf, shot } from './support';

/** Imagenología 2.9.0: solicitud con prioridad, proyecciones, imágenes elegidas para el PDF, versión con adenda y mesa de trabajo. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQiAolCTGMahjVMHw1AAAhV9cBdrVo6wAAAABJRU5ErkJggg==',
  'base64',
);

test('imagenología: mesa de trabajo, prioridad, proyecciones y PDF versionado', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar la especialidad y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Imagenología/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Luna');
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  await test.step('Solicitud urgente de radiografía con proyecciones e imagen fuera del PDF', async () => {
    await page.getByRole('button', { name: 'Nuevo estudio' }).click();
    const sheet = dialog(page, 'Nuevo estudio de imagen');
    await sheet.getByRole('radio', { name: 'Radiografía de tórax' }).click();
    await sheet.getByRole('radio', { name: 'Urgente' }).click();
    await sheet.getByText('Es solo la solicitud').click();
    await sheet.getByRole('button', { name: 'Registrar la solicitud' }).click();
    await expect(page).toHaveURL(/#\/estudios\/[^/]+$/);
    await expect(page.getByText(/IM-0001/).first()).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Estado del estudio' }).getByRole('radio', { name: 'Solicitud' })).toBeChecked();
    await expect(page.locator('span', { hasText: /^Urgente$/ })).toBeVisible();
    await expect(page.getByText(/Para emitir informes te falta tu firma y tu RUT o registro profesional/)).toBeVisible();

    await page.getByRole('radiogroup', { name: 'Estado del estudio' }).getByRole('radio', { name: 'En proceso' }).click();
    const proj = page.getByRole('group', { name: 'Proyecciones' });
    await proj.getByRole('button', { name: 'LLD' }).click();
    await proj.getByRole('button', { name: 'VD' }).click();
    await page.getByTestId('attachment-input').setInputFiles({ name: 'rx.png', mimeType: 'image/png', buffer: PNG });
    await expectToast(page, 'Archivo guardado');
    await page.getByRole('button', { name: /^En el PDF/ }).click();
    await expect(page.getByRole('button', { name: /^Fuera del PDF/ })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('textbox', { name: /^Conclusión/ }).fill('Patrón bronquial leve.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await shot(page, testInfo, 'imagen-solicitud');
    await page.getByRole('button', { name: 'Finalizar informe' }).click();
    const fin = dialog(page, 'Finalizar el informe');
    await expect(fin).toContainText('el PDF saldrá sin eso');
    await fin.getByRole('button', { name: 'Finalizar igual' }).click();
    await expectToast(page, 'Informe finalizado');
    await expect(page.getByText('Entregado', { exact: true })).toBeVisible();
    await expect(page.getByText('Proyecciones: LLD, VD')).toBeVisible();
  });

  await test.step('Adenda: el PDF pasa a la versión 2, sin la imagen quitada', async () => {
    await page.getByRole('button', { name: 'Agregar adenda' }).click();
    const add = dialog(page, 'Agregar adenda');
    await add.getByLabel('Texto de la adenda').fill('Se agrega proyección oblicua: sin cambios.');
    await add.getByRole('button', { name: 'Agregar' }).click();
    await expectToast(page, 'Adenda agregada');
    await expect(page.getByText('Versión 2', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Informe en PDF' }).click();
    const file = await clickAndDownload(page, dialog(page, 'Documento listo').getByRole('button', { name: 'Descargar' }), testInfo);
    expect(file.name).toMatch(/^informe-IM-0001-Radiografia_de_torax-Luna-\d{4}-\d{2}-\d{2}-v2\.pdf$/i);
    const doc = await readPdf(file.bytes);
    for (const s of ['IM-0001', 'Versión 2', 'LLD, VD', 'reemplaza a la versión 1', 'Patrón bronquial leve.']) expect(doc.text).toContain(s);
    expect(doc.text).not.toContain('Imágenes');
  });

  await test.step('Mesa de trabajo: pendientes, cancelados y búsqueda', async () => {
    await page.goto('./#/pacientes');
    await page.getByRole('link', { name: /Luna/ }).click();
    await page.getByRole('button', { name: 'Nuevo estudio' }).click();
    const sheet = dialog(page, 'Nuevo estudio de imagen');
    await sheet.getByRole('radio', { name: 'Prioritario' }).click();
    await sheet.getByRole('button', { name: 'Crear y abrir el informe' }).click();
    await expect(page.getByText(/IM-0002/).first()).toBeVisible();

    await menu(page, 'Estudios de imagen');
    const bench = page.getByRole('group', { name: 'Mesa de trabajo' });
    await expect(bench).toContainText('Pendientes1');
    await expect(bench).toContainText('1 con prioridad');
    await expect(bench).toContainText('1informe entregado');
    await expect(page.getByRole('link', { name: /Luna · Ecografía abdominal/ })).toContainText('Prioritario');
    await page.getByRole('link', { name: /Luna · Ecografía abdominal/ }).click();
    await page.getByRole('radiogroup', { name: 'Estado del estudio' }).getByRole('radio', { name: 'Cancelado' }).click();
    await page.getByLabel('Motivo de la cancelación (opcional)').fill('La clínica lo derivó a otro centro.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await page.getByRole('button', { name: 'Finalizar informe' }).click();
    await expectToast(page, 'Cambia el estado a «En proceso» para finalizar el informe.');

    await menu(page, 'Estudios de imagen');
    await expect(page.getByText('No hay estudios pendientes')).toBeVisible();
    await page.getByRole('button', { name: 'Cancelado (1)' }).click();
    await expect(page.getByRole('link', { name: /Luna · Ecografía abdominal/ })).toBeVisible();
    await page.getByRole('button', { name: /^Todos/ }).click();
    await page.getByLabel('Buscar estudios').fill('pérez');
    await expect(page.getByRole('link', { name: /Luna ·/ })).toHaveCount(2);
    await page.getByLabel('Buscar estudios').fill('IM-0001');
    await expect(page.getByRole('link', { name: /Luna ·/ })).toHaveCount(1);
    await page.getByLabel('Buscar estudios').fill('Rocky');
    await expect(page.getByText('Sin resultados')).toBeVisible();
    await shot(page, testInfo, 'imagen-mesa');
  });

  expect(errors).toEqual([]);
});
