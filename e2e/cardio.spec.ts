import { expect, test } from '@playwright/test';
import { createAccount, dialog, E2E_APP_ID, expectToast, menu, shot } from './support';

/**
 * Cardiología: etapa ACVIM y objetivo de frecuencia respiratoria que fija la profesional, contador de respiraciones,
 * frecuencias informadas por el tutor comparadas con el objetivo, presión arterial con promedio de lecturas y
 * ecocardiografía desde la ficha.
 */
test('cardiología: etapa ACVIM, frecuencia respiratoria con contador, presión arterial y ecocardiografía', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Reloj controlable para el contador de respiraciones (el tiempo corre normal hasta que se adelanta).
  await page.clock.install();
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar Cardiología y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Cardiología/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');

    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Toby');
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  await test.step('Etapa ACVIM y objetivo: la app no sugiere nada', async () => {
    const card = page.getByRole('group', { name: 'Evaluación cardiológica' });
    await expect(card).toContainText('Sin etapa ACVIM registrada.');
    await page.getByRole('button', { name: 'Registrar evaluación' }).click();
    const sheet = dialog(page, 'Registrar evaluación cardiológica');
    for (const s of ['A', 'B1', 'B2', 'C', 'D']) await expect(sheet.getByRole('radio', { name: s, exact: true })).toHaveAttribute('aria-checked', 'false');
    await expect(sheet.getByLabel(/Objetivo de frecuencia respiratoria/)).toHaveValue('');
    await sheet.getByRole('button', { name: 'Guardar evaluación' }).click();
    await expect(sheet.getByText('Elige una etapa o escribe un objetivo de frecuencia respiratoria')).toBeVisible();
    await sheet.getByRole('radio', { name: 'B2', exact: true }).click();
    await sheet.getByLabel('Enfermedad (opcional)').fill('Degeneración mixomatosa mitral');
    await sheet.getByLabel(/Objetivo de frecuencia respiratoria/).fill('30');
    await sheet.getByRole('button', { name: 'Guardar evaluación' }).click();
    await expectToast(page, 'Evaluación guardada');
    await expect(card).toContainText('ACVIM B2 · Degeneración mixomatosa mitral');
    await expect(card).toContainText('hasta 30 por minuto');
    await expect(page.getByText('ACVIM B2', { exact: true })).toBeVisible();
  });

  await test.step('Contador de respiraciones en la clínica', async () => {
    await page.getByRole('button', { name: 'Registrar frecuencia respiratoria' }).click();
    const sheet = dialog(page, 'Frecuencia respiratoria en reposo');
    await sheet.getByRole('radio', { name: 'Yo, en la clínica' }).click();
    const counter = sheet.getByRole('group', { name: 'Contador de respiraciones' });
    await counter.getByRole('radio', { name: '15 s' }).click();
    await counter.getByRole('button', { name: 'Empezar a contar' }).click();
    for (let i = 0; i < 6; i++) await counter.getByRole('button', { name: 'Respiración' }).click();
    await expect(counter).toContainText('6 respiraciones');
    await page.clock.fastForward(16_000);
    await expect(sheet.getByLabel('Respiraciones por minuto')).toHaveValue('24');
    await sheet.getByRole('button', { name: 'Guardar frecuencia' }).click();
    await expectToast(page, 'Frecuencia guardada');
  });

  await test.step('Frecuencia informada por el tutor sobre el objetivo', async () => {
    await page.getByRole('button', { name: 'Registrar frecuencia respiratoria' }).click();
    const sheet = dialog(page, 'Frecuencia respiratoria en reposo');
    await sheet.getByRole('radio', { name: 'El tutor, en casa' }).click();
    await expect(sheet.getByRole('group', { name: 'Contador de respiraciones' })).toHaveCount(0);
    await sheet.getByLabel('Respiraciones por minuto').fill('36');
    await sheet.getByLabel('Nota (opcional)').fill('Durmiendo');
    await sheet.getByRole('button', { name: 'Guardar frecuencia' }).click();
    await expectToast(page, 'Frecuencia guardada');
    const card = page.getByRole('group', { name: 'Evaluación cardiológica' });
    await expect(card).toContainText('Última frecuencia: 36 por minuto');
    await expect(card).toContainText('1 registro sobre el objetivo');
    await expect(page.getByText('Sobre el objetivo', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de Frecuencia respiratoria en reposo/ })).toBeVisible();
  });

  await test.step('Presión arterial con promedio de lecturas', async () => {
    await page.getByRole('button', { name: 'Registrar presión' }).click();
    const sheet = dialog(page, 'Registrar presión arterial');
    await sheet.getByRole('button', { name: 'Guardar presión' }).click();
    await expect(sheet.getByText('Escribe al menos una lectura')).toBeVisible();
    await sheet.getByLabel(/Lecturas de presión sistólica/).fill('180, 150 160, 155');
    await expect(sheet.getByText('Promedio: 161 mmHg')).toBeVisible();
    await sheet.getByLabel('No usar la primera lectura en el promedio').check();
    await expect(sheet.getByText('Promedio: 155 mmHg')).toBeVisible();
    await expect(sheet).toContainText('diferencia entre la más alta y la más baja: 10 mmHg');
    await sheet.getByLabel('Método').selectOption({ label: 'Doppler' });
    await sheet.getByRole('button', { name: 'Guardar presión' }).click();
    await expectToast(page, 'Presión guardada');
    await expect(page.getByText('155 mmHg', { exact: true })).toBeVisible();
    await expect(page.getByText(/promedio de 3 lecturas \(sin la primera\) · Doppler/)).toBeVisible();
    await shot(page, testInfo, 'cardio-ficha');
  });

  await test.step('Ecocardiografía desde la ficha, sin activar Imagenología', async () => {
    await page.getByRole('button', { name: 'Nuevo estudio' }).click();
    const sheet = dialog(page, 'Nuevo estudio de imagen');
    await expect(sheet.getByRole('radio', { name: 'Ecocardiografía' })).toHaveAttribute('aria-checked', 'true');
    await sheet.getByRole('button', { name: 'Crear y abrir el informe' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ecocardiografía' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /AI\/Ao/ })).toHaveValue('');
  });

  await test.step('Insignia ACVIM en la lista de pacientes', async () => {
    await page.goto('./#/pacientes');
    await expect(page.getByText('ACVIM B2')).toBeVisible();
  });

  expect(errors).toEqual([]);
});
