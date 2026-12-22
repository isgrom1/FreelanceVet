import { describe, expect, it } from 'vitest';
import type { ImagingStudy, Profile } from '@/data/schema';
import { formatFolio, isOverdue, missingForReport, nextFolio, reportVersion, workState, workbenchCounts, workbenchOrder } from './imaging';

const s = (x: Partial<ImagingStudy>) => ({ id: x.folio ? String(x.folio) : 'x', date: '2026-12-01', createdAt: '2026-12-01T10:00:00Z', status: 'draft', ...x }) as ImagingStudy;

describe('imagenología: mesa de trabajo', () => {
  it('folio correlativo y su formato', () => {
    expect(nextFolio([s({ folio: 3 }), s({}), s({ folio: 7 })])).toBe(8);
    expect(nextFolio([])).toBe(1);
    expect(formatFolio(12)).toBe('IM-0012');
    expect(formatFolio(undefined)).toBeUndefined();
  });

  it('estado, atraso y versión del informe', () => {
    expect(workState(s({}))).toBe('in_progress');
    expect(workState(s({ stage: 'requested' }))).toBe('requested');
    expect(workState(s({ status: 'final', stage: 'requested' }))).toBe('delivered');
    expect(isOverdue(s({ dueDate: '2026-12-19' }), '2026-12-20')).toBe(true);
    expect(isOverdue(s({ dueDate: '2026-12-19', stage: 'cancelled' }), '2026-12-20')).toBe(false);
    expect(isOverdue(s({ dueDate: '2026-12-20' }), '2026-12-20')).toBe(false);
    expect(reportVersion(s({}))).toBe(0);
    expect(reportVersion(s({ status: 'final' }))).toBe(1);
    expect(reportVersion(s({ status: 'final', addenda: [{ at: '2026-12-02T10:00:00Z', text: 'a' }] }))).toBe(2);
  });

  it('orden: pendientes urgentes primero, luego por plazo; entregados al final', () => {
    const list = [
      s({ folio: 1, status: 'final', date: '2026-12-10' }),
      s({ folio: 2, dueDate: '2026-12-30' }),
      s({ folio: 3, priority: 'urgent' }),
      s({ folio: 4, dueDate: '2026-12-22' }),
      s({ folio: 5, stage: 'cancelled' }),
    ].sort(workbenchOrder);
    expect(list.map((x) => x.folio)).toEqual([3, 4, 2, 1, 5]);
    const c = workbenchCounts([...list, s({ folio: 6, status: 'final', finalizedAt: '2026-12-20T15:00:00' })], '2026-12-20');
    expect(c).toMatchObject({ pending: 3, prioritized: 1, deliveredToday: 1 });
  });

  it('datos que faltan para firmar', () => {
    expect(missingForReport(undefined)).toEqual(['tu nombre', 'tu firma', 'tu RUT o registro profesional']);
    expect(missingForReport({ fullName: 'Dra. X', signatureAttachmentId: 'a', rut: '1-9' } as Profile)).toEqual([]);
  });
});
