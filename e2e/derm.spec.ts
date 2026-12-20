import { expect, test } from '@playwright/test';
import { createAccount, dialog, E2E_APP_ID, expectToast, menu, shot } from './support';

/**
 * Dermatología: control con zonas, lesiones e intensidad, picazón del tutor, escala por nombre y puntaje, foto por zona
 * comparada con el control anterior, y evolución en la ficha. El control nuevo parte vacío.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQiAolCTGMahjVMHw1AAAhV9cBdrVo6wAAAABJRU5ErkJggg==',
  'base64',
);

test('dermatología: zonas, picazón, escala, fotos por zona y evolución', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar Dermatología y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Dermatología/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Lola');
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  const markZone = async (zone: string, grade: string, lesions: string[]) => {
    await page.getByRole('button', { name: zone, exact: true }).click();
    const sheet = dialog(page, zone);
    await sheet.getByRole('button', { name: 'Listo' }).click();
    await expect(sheet.getByText('Elige la intensidad')).toBeVisible();
    await sheet.getByRole('radio', { name: grade }).click();
    for (const l of lesions) await sheet.getByRole('button', { name: l, exact: true }).click();
    await sheet.getByRole('button', { name: 'Listo' }).click();
    await expect(page.getByRole('button', { name: `${zone}: ${grade.toLowerCase()}` })).toBeVisible();
  };

  await test.step('Primer control', async () => {
    await page.getByRole('button', { name: 'Nuevo control' }).click();
    await expect(page).toHaveURL(/#\/dermatologia\/[^/]+$/);
    await page.getByRole('radiogroup', { name: 'Picazón según el tutor' }).getByRole('radio', { name: '8', exact: true }).click();
    await markZone('Axila izquierda', 'Severa', ['Eritema', 'Liquenificación']);
    await markZone('Mano derecha (dedos y almohadillas)', 'Moderada', ['Alopecia']);
    await page.getByRole('button', { name: 'Agregar escala' }).click();
    await page.getByLabel('Escala 1', { exact: true }).fill('CADESI-04');
    await page.getByLabel('Puntaje 1').fill('40');
    await page.getByLabel('Zona de la foto').selectOption({ label: 'Axila izquierda' });
    await page.getByTestId('attachment-input').setInputFiles({ name: 'axila.png', mimeType: 'image/png', buffer: PNG });
    await expectToast(page, 'Archivo guardado');
    await expect(page.getByRole('group', { name: 'Fotos de Axila izquierda' })).toContainText('Sin foto anterior de esta zona.');
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(page.getByText('2 zonas · picazón 8/10 · CADESI-04 40')).toBeVisible();
  });

  await test.step('Segundo control: parte vacío y compara la foto de la zona', async () => {
    await page.getByRole('button', { name: 'Nuevo control' }).click();
    await expect(page.getByText('Solo como referencia: este control parte vacío.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Axila izquierda', exact: true })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Picazón según el tutor' }).getByRole('radio', { checked: true })).toHaveCount(0);
    await page.getByRole('radiogroup', { name: 'Picazón según el tutor' }).getByRole('radio', { name: '3', exact: true }).click();
    await markZone('Axila izquierda', 'Leve', ['Eritema']);
    await page.getByRole('button', { name: 'Agregar escala' }).click();
    await page.getByLabel('Escala 1', { exact: true }).fill('CADESI-04');
    await page.getByLabel('Puntaje 1').fill('12');
    await page.getByLabel('Zona de la foto').selectOption({ label: 'Axila izquierda' });
    await page.getByTestId('attachment-input').setInputFiles({ name: 'axila2.png', mimeType: 'image/png', buffer: PNG });
    await expectToast(page, 'Archivo guardado');
    const pair = page.getByRole('group', { name: 'Fotos de Axila izquierda' });
    await expect(pair).toContainText(/Antes · \d{2}-\d{2}-\d{4}/);
    await expect(pair.locator('img')).toHaveCount(2);
    await expect(page.getByText('Guardado automáticamente')).toBeVisible();
    await shot(page, testInfo, 'derm-control');
    await page.getByRole('button', { name: 'Atrás' }).click();
  });

  await test.step('Evolución en la ficha', async () => {
    await expect(page.getByText('1 zona · picazón 3/10 · CADESI-04 12')).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de Picazón según el tutor/ })).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de CADESI-04/ })).toBeVisible();
    await shot(page, testInfo, 'derm-ficha');
  });

  expect(errors).toEqual([]);
});
