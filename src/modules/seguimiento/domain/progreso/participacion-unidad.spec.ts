import { unidadSinParticipacion } from './participacion-unidad';

const co = (dia: string, hora: string) =>
  new Date(`2026-12-${dia}T${hora}:00-05:00`);

describe('unidadSinParticipacion', () => {
  const inicio = co('01', '18:57');
  const fin = co('08', '18:57');

  it('es true cuando no hubo ninguna interacción en la unidad', () => {
    expect(unidadSinParticipacion([], inicio, fin)).toBe(true);
  });

  it('es false con una interacción dentro de la unidad', () => {
    expect(unidadSinParticipacion([co('04', '10:00')], inicio, fin)).toBe(
      false,
    );
  });

  it('cuenta el instante de inicio y lo del último día antes del fin', () => {
    expect(unidadSinParticipacion([inicio], inicio, fin)).toBe(false);
    expect(unidadSinParticipacion([co('08', '10:00')], inicio, fin)).toBe(
      false,
    );
  });

  it('el instante de fin y lo anterior al inicio son de otra unidad', () => {
    expect(unidadSinParticipacion([co('01', '10:00'), fin], inicio, fin)).toBe(
      true,
    );
  });
});
