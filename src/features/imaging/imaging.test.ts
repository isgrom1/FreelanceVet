import { describe, expect, it } from 'vitest';
import type { Clinic } from '@/data/schema';
import { emptySections, measureSlots, MODALITIES, studyTitle } from './templates';
import { measureDelta } from './StudyCompare';
import { suggestedRate } from './ImagingSection';

describe('imagenología: plantillas', () => {
  it('cada tipo trae secciones y ninguna medida trae valores', () => {
    for (const def of Object.values(MODALITIES)) {
      expect(def.sections.length).toBeGreaterThan(0);
      expect(new Set(def.sections.map((s) => s.key)).size).toBe(def.sections.length);
      for (const m of def.measures) expect(Object.keys(m).sort()).toEqual(['key', 'label', 'unit']);
    }
    expect(emptySections('abdominal_us').every((s) => s.findings === '')).toBe(true);
    expect(emptySections('abdominal_us').map((s) => s.title)).toContain('Riñón izquierdo');
  });

  it('nombre del estudio y medidas propias', () => {
    expect(studyTitle({ modality: 'echo' })).toBe('Ecocardiografía');
    expect(studyTitle({ modality: 'other', title: 'Ecografía cervical' })).toBe('Ecografía cervical');
    const slots = measureSlots({ modality: 'ocular_us', measurements: [{ key: 'custom_1', label: 'Grosor del cristalino', unit: 'mm', value: 4 }] });
    expect(slots.map((s) => s.label)).toEqual(['Longitud axial OD', 'Longitud axial OI', 'Grosor del cristalino']);
  });

  it('diferencia entre medidas sin interpretarla', () => {
    expect(measureDelta(6.2, 5)).toBe('+1,2 (+24 %)');
    expect(measureDelta(4, 5)).toBe('−1 (−20 %)');
    expect(measureDelta(5, 5)).toBe('±0 (±0 %)');
  });

  it('sugiere el monto de la clínica según el nombre', () => {
    const clinic = {
      rates: [
        { id: 'c', name: 'Consulta', amountCLP: 20000 },
        { id: 'e', name: 'Ecografía abdominal', amountCLP: 35000 },
        { id: 'k', name: 'Ecocardiografía', amountCLP: 45000 },
      ],
    } as Clinic;
    expect(suggestedRate(clinic, 'abdominal_us')).toBe('e');
    expect(suggestedRate(clinic, 'echo')).toBe('k');
    expect(suggestedRate(clinic, 'skeletal_rx')).toBe('c');
    expect(suggestedRate(undefined, 'echo')).toBeUndefined();
  });
});

describe('imagenología: informes, adendas y cobro', () => {
  it('el informe finalizado solo admite adendas y el monto de la clínica, y se suma al cobro del mes', async () => {
    const { freshAccount, makePatient, makeTutor } = await import('@/test/helpers');
    const { insert, update } = await import('@/data/repo');
    const { useDataStore, getRecord } = await import('@/data/store');
    const { todayISO } = await import('@/lib/dates');
    const { addAddendum, createStudy, deleteDraftStudy, finalizeStudy, measureSeries, previousStudy } = await import('./imaging');
    const { clinicMonthFees } = await import('@/features/clinics/fees');
    await freshAccount();
    const clinic = await insert('clinics', {
      name: 'Clínica Norte',
      street: 'Av. 2',
      hours: [],
      active: true,
      feePerConsultationCLP: 20000,
      rates: [
        { id: 'c', name: 'Consulta', amountCLP: 20000 },
        { id: 'e', name: 'Ecografía abdominal', amountCLP: 35000 },
      ],
    });
    const p = await makePatient((await makeTutor()).id, 'Mora');
    const today = todayISO();
    const month = today.slice(0, 7);
    const older = await createStudy({ patientId: p.id, modality: 'abdominal_us', date: `${month}-01`, clinicId: clinic.id, clinicRateId: 'e' });
    await update('imagingStudies', older.id, { measurements: [{ key: 'kidney_l_length', label: 'Riñón izquierdo, longitud', unit: 'cm', value: 4.1 }], conclusion: 'Sin cambios relevantes.' });
    await finalizeStudy(older.id);
    const st = await createStudy({ patientId: p.id, modality: 'abdominal_us', date: today, clinicId: clinic.id, clinicRateId: 'e' });

    // Sin conclusión no se finaliza.
    await expect(finalizeStudy(st.id)).rejects.toThrow(/conclusión/);
    await update('imagingStudies', st.id, { measurements: [{ key: 'kidney_l_length', label: 'Riñón izquierdo, longitud', unit: 'cm', value: 4.6 }], conclusion: 'Conclusión de prueba.' });

    // El borrador no se cobra todavía.
    let f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.draftStudies).toHaveLength(1);
    expect(f.gross).toBe(35000);

    await finalizeStudy(st.id);
    f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.studies).toHaveLength(2);
    expect(f.count).toBe(2);
    expect(f.gross).toBe(70000);

    // Bloqueado: no cambia lo clínico, sí el monto y las adendas.
    await expect(update('imagingStudies', st.id, { conclusion: 'Otra' })).rejects.toThrow(/adenda/);
    await update('imagingStudies', st.id, { clinicRateId: 'c' });
    expect(clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month).gross).toBe(55000);
    await addAddendum(st.id, 'Se agrega medida del bazo.');
    await addAddendum(st.id, 'Segunda adenda.');
    expect(getRecord('imagingStudies', st.id)!.addenda!.map((a) => a.text)).toEqual(['Se agrega medida del bazo.', 'Segunda adenda.']);
    // Una adenda anterior no se puede reescribir.
    await expect(update('imagingStudies', st.id, (cur) => ({ ...cur, addenda: [{ at: cur.addenda![0].at, text: 'Cambiada' }, cur.addenda![1], { at: new Date().toISOString(), text: 'Tercera' }] }))).rejects.toThrow();

    // Comparación y evolución.
    const t = useDataStore.getState().tables;
    expect(previousStudy(t, getRecord('imagingStudies', st.id)!)?.id).toBe(older.id);
    expect(measureSeries(t, p.id, 'abdominal_us', 'kidney_l_length').map((x) => x.value)).toEqual([4.1, 4.6]);

    // Un informe finalizado no se elimina; un borrador sí.
    await expect(deleteDraftStudy(st.id)).rejects.toThrow();
    const draft = await createStudy({ patientId: p.id, modality: 'echo', date: today });
    await deleteDraftStudy(draft.id);
    expect(getRecord('imagingStudies', draft.id)).toBeUndefined();
  });
});
