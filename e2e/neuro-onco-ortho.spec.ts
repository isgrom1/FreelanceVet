import { expect, test } from '@playwright/test';
import { createAccount, dialog, E2E_APP_ID, expectToast, menu, shot } from './support';

/** Neurología (diario de crisis), Oncología (lesiones y ciclos) y Traumatología (goniometría y escalas). */
test('neurología, oncología y traumatología', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar las tres especialidades y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    for (const s of [/Neurología/, /Oncología/, /Traumatología/]) await page.getByRole('checkbox', { name: s }).check();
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

  await test.step('Crisis', async () => {
    await page.getByRole('button', { name: 'Registrar crisis' }).click();
    const sheet = dialog(page, 'Registrar crisis');
    await sheet.getByRole('button', { name: 'Guardar crisis' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Indica quién vio la crisis.');
    await sheet.getByRole('radio', { name: 'El tutor' }).click();
    await sheet.getByLabel('Duración: minutos').fill('1');
    await sheet.getByLabel('Duración: segundos').fill('30');
    await sheet.getByRole('radio', { name: 'Generalizada' }).click();
    await sheet.getByLabel(/Número de crisis/).fill('2');
    await sheet.getByRole('button', { name: 'Guardar crisis' }).click();
    await expectToast(page, 'Crisis registrada');
    const sum = page.getByRole('group', { name: 'Resumen de crisis' });
    await expect(sum).toContainText('Hoy');
    await expect(sum).toContainText('2 crisis');
    await expect(page.getByText('Generalizada · 1 min 30 s · la vio el tutor')).toBeVisible();
  });

  const measure = async (dims: string[]) => {
    await page.getByRole('button', { name: 'Medir lesión' }).click();
    const sheet = dialog(page, 'Medir lesión');
    await sheet.getByLabel('Lesión').fill('Nódulo mamario M2');
    for (const [i, d] of dims.entries()) await sheet.getByLabel(`Medida ${i + 1}`).fill(d);
    await sheet.getByRole('button', { name: 'Guardar medida' }).click();
    await expectToast(page, 'Medida guardada');
  };

  await test.step('Lesión medida dos veces y ciclo con efecto adverso', async () => {
    await measure(['30', '20']);
    await measure(['24', '15']);
    const card = page.getByRole('group', { name: 'Lesión Nódulo mamario M2' });
    await expect(card).toContainText('Última: 24 × 15 mm');
    await expect(card).toContainText('Desde la primera medida: −20 %');
    await page.getByRole('button', { name: 'Registrar ciclo' }).click();
    const sheet = dialog(page, 'Registrar ciclo');
    await sheet.getByLabel('Protocolo o tratamiento').fill('Protocolo indicado');
    await sheet.getByLabel('Ciclo n.º (opcional)').fill('2');
    await sheet.getByRole('button', { name: 'Agregar efecto adverso' }).click();
    await sheet.getByLabel('Efecto 1', { exact: true }).fill('Neutropenia');
    await sheet.getByRole('button', { name: 'Guardar ciclo' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Cada efecto adverso necesita su nombre y su grado.');
    await sheet.getByRole('radiogroup', { name: 'Grado del efecto 1' }).getByRole('radio', { name: 'Grado 3' }).click();
    await sheet.getByRole('button', { name: 'Guardar ciclo' }).click();
    await expectToast(page, 'Ciclo guardado');
    await expect(page.getByText('Protocolo indicado · ciclo 2')).toBeVisible();
    await expect(page.getByText('Grado 3', { exact: true })).toBeVisible();
  });

  const ortho = async (flex: string, ext: string, score: string) => {
    await page.getByRole('button', { name: 'Nuevo control' }).click();
    const sheet = dialog(page, 'Control de traumatología');
    await sheet.getByRole('button', { name: 'Agregar articulación' }).click();
    await sheet.getByLabel('Articulación 1', { exact: true }).selectOption({ label: 'Rodilla' });
    await sheet.getByRole('radiogroup', { name: 'Lado de la articulación 1' }).getByRole('radio', { name: 'Izquierdo' }).click();
    await sheet.getByLabel('Flexión 1').fill(flex);
    await sheet.getByLabel('Extensión 1').fill(ext);
    await sheet.getByRole('button', { name: 'Agregar escala' }).click();
    await sheet.getByLabel('Escala 1', { exact: true }).fill('LOAD');
    await sheet.getByLabel('Puntaje 1').fill(score);
    await sheet.getByRole('button', { name: 'Guardar control' }).click();
    await expectToast(page, 'Control guardado');
  };

  await test.step('Goniometría y escala en dos controles', async () => {
    await ortho('60', '140', '30');
    await ortho('45', '150', '18');
    const card = page.getByRole('group', { name: 'Rodilla izquierda', exact: true });
    await expect(card).toContainText('Flexión 45° · extensión 150° · rango 105°');
    await expect(page.getByRole('group', { name: /Gráfico de Rango de movimiento de Rodilla izquierda/ })).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de LOAD/ })).toBeVisible();
    await shot(page, testInfo, 'neuro-onco-trauma');
  });

  expect(errors).toEqual([]);
});
