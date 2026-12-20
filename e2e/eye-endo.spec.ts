import { expect, test } from '@playwright/test';
import { createAccount, dialog, E2E_APP_ID, expectToast, menu, shot } from './support';

/** Oftalmología (examen por ojo con evolución) y Endocrinología (curvas de glucosa comparadas). */
test('oftalmología y endocrinología: examen por ojo y curvas de glucosa', async ({ page }, testInfo) => {
  test.skip(E2E_APP_ID !== 'freelancevet', 'Solo en FreelanceVet');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, undefined, 'clinicas');

  await test.step('Activar las dos especialidades y registrar paciente', async () => {
    await menu(page, 'Mi forma de trabajar');
    await page.getByRole('checkbox', { name: /Oftalmología/ }).check();
    await page.getByRole('checkbox', { name: /Endocrinología/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expectToast(page, 'Forma de trabajar guardada');
    await menu(page, 'Tutores');
    await page.getByRole('link', { name: 'Nuevo' }).click();
    await page.locator('#t-name').fill('Ana Pérez');
    await page.locator('#t-phone').fill('9 5555 1234');
    await page.getByRole('button', { name: 'Guardar tutor' }).click();
    await expectToast(page, 'Tutor registrado');
    await page.getByRole('link', { name: 'Registrar paciente' }).click();
    await page.locator('#p-name').fill('Michi');
    await page.getByRole('button', { name: 'Guardar paciente' }).click();
    await expectToast(page, 'Paciente registrado');
  });

  const eyeExam = async (sttOd: string, iopOi: string, fluorOd?: string) => {
    await page.getByRole('button', { name: 'Nuevo examen' }).click();
    const sheet = dialog(page, 'Examen oftalmológico');
    await expect(sheet.getByLabel('Schirmer OD')).toHaveValue('');
    await expect(sheet.getByLabel('Presión OI')).toHaveValue('');
    await sheet.getByLabel('Schirmer OD').fill(sttOd);
    await sheet.getByLabel('Presión OI').fill(iopOi);
    if (fluorOd) await sheet.getByRole('radiogroup', { name: 'Fluoresceína OD' }).getByRole('radio', { name: fluorOd }).click();
    await sheet.getByRole('button', { name: 'Guardar examen' }).click();
    await expectToast(page, 'Examen guardado');
  };

  await test.step('Dos exámenes oftalmológicos y evolución', async () => {
    await page.getByRole('button', { name: 'Nuevo examen' }).click();
    const sheet = dialog(page, 'Examen oftalmológico');
    await expect(sheet).toContainText('Schirmer antes de cualquier gota');
    await sheet.getByRole('button', { name: 'Guardar examen' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Escribe al menos un valor o una nota.');
    await sheet.getByRole('button', { name: 'Cerrar' }).click();
    await eyeExam('8', '22');
    await eyeExam('12,5', '31', 'Positiva');
    const table = page.getByRole('table', { name: 'Último examen oftalmológico' });
    await expect(table.getByRole('row', { name: /Schirmer/ })).toContainText('12,5');
    await expect(table.getByRole('row', { name: /Presión/ })).toContainText('31');
    await expect(table.getByRole('row', { name: /Fluoresceína/ })).toContainText('Positiva');
    await expect(page.getByRole('group', { name: /Gráfico de Schirmer OD/ })).toBeVisible();
    await expect(page.getByRole('group', { name: /Gráfico de Presión intraocular OI/ })).toBeVisible();
  });

  const curve = async (setting: string, values: Array<[string, string]>) => {
    await page.getByRole('button', { name: 'Nueva curva' }).click();
    const sheet = dialog(page, 'Nueva curva de glucosa');
    await sheet.getByRole('radio', { name: setting }).click();
    for (const [i, [time, value]] of values.entries()) {
      if (i > 0) await sheet.getByRole('button', { name: 'Agregar valor' }).click();
      await sheet.getByLabel(`Hora ${i + 1}`).fill(time);
      await sheet.getByLabel(`Glucosa ${i + 1}`).fill(value);
    }
    await sheet.getByLabel('Insulina y dosis (opcional)').fill('Insulina indicada por la profesional');
    await sheet.getByRole('button', { name: 'Guardar curva' }).click();
    await expectToast(page, 'Curva guardada');
  };

  await test.step('Dos curvas de glucosa con la anterior para comparar', async () => {
    await curve('En la clínica', [
      ['08:00', '420'],
      ['10:00', '350'],
      ['12:00', '300'],
    ]);
    await curve('En casa', [
      ['08:00', '380'],
      ['10:00', '250'],
      ['12:00', '160'],
      ['14:00', '210'],
    ]);
    await expect(page.getByText('Más bajo 160 (12:00) · más alto 380 (08:00) · promedio 250 mg/dL').first()).toBeVisible();
    await expect(page.getByRole('img', { name: /Curva de glucosa: .*4 valores; Anterior .*3 valores/ })).toBeVisible();
    await shot(page, testInfo, 'ojo-glucosa');
  });

  expect(errors).toEqual([]);
});
