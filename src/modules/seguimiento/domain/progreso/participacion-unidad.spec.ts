import { unidadSinParticipacion } from './participacion-unidad';

describe('unidadSinParticipacion', () => {
  const inicio = '2026-12-01';
  const fin = '2026-12-07';

  it('es true cuando no hubo ninguna interacción en la unidad', () => {
    expect(unidadSinParticipacion([], inicio, fin)).toBe(true);
  });

  it('es false con una interacción dentro de la unidad', () => {
    expect(unidadSinParticipacion(['2026-12-04'], inicio, fin)).toBe(false);
  });

  it('cuenta el primer y el último día de la unidad', () => {
    expect(unidadSinParticipacion([inicio], inicio, fin)).toBe(false);
    expect(unidadSinParticipacion([fin], inicio, fin)).toBe(false);
  });

  it('ignora las interacciones de otras unidades', () => {
    expect(
      unidadSinParticipacion(['2026-11-30', '2026-12-08'], inicio, fin),
    ).toBe(true);
  });
});
