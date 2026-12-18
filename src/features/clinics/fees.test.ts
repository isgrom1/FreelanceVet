import { describe, expect, it } from 'vitest';
import { honorariosRetentionRate } from './fees';

describe('retención de boletas de honorarios', () => {
  it('sigue el calendario de la Ley 21.133', () => {
    expect(honorariosRetentionRate(2026)).toBe(0.1525);
    expect(honorariosRetentionRate(2027)).toBe(0.16);
    expect(honorariosRetentionRate(2030)).toBe(0.17);
  });
});
