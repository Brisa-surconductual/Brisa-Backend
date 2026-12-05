import { calcularRangoCronogramaUsuario } from './rango-cronograma-usuario.policy';

describe('calcularRangoCronogramaUsuario (RF-22B)', () => {
  const fechaInicioUsuario = new Date('2026-09-07T15:00:00.000Z');

  it('calcula el rango individual hasta el final del último día de la plantilla', () => {
    expect(
      calcularRangoCronogramaUsuario(fechaInicioUsuario, [
        {
          fechaInicio: new Date('2026-01-08T00:00:00.000Z'),
          fechaFin: new Date('2026-01-22T00:00:00.000Z'),
        },
        {
          fechaInicio: new Date('2026-01-01T00:00:00.000Z'),
          fechaFin: new Date('2026-01-08T00:00:00.000Z'),
        },
      ]),
    ).toEqual({
      fechaInicio: fechaInicioUsuario,
      fechaFin: new Date('2026-09-29T15:00:00.000Z'),
    });
  });

  it('una unidad de un solo día dura un día', () => {
    const dia = new Date('2026-01-01T00:00:00.000Z');
    expect(
      calcularRangoCronogramaUsuario(fechaInicioUsuario, [
        { fechaInicio: dia, fechaFin: dia },
      ])?.fechaFin,
    ).toEqual(new Date('2026-09-08T15:00:00.000Z'));
  });

  it('no tiene rango sin unidades temporales', () => {
    expect(calcularRangoCronogramaUsuario(fechaInicioUsuario, [])).toBeNull();
  });

  it('no tiene rango si la duración de la plantilla es negativa', () => {
    expect(
      calcularRangoCronogramaUsuario(fechaInicioUsuario, [
        {
          fechaInicio: new Date('2026-01-22T00:00:00.000Z'),
          fechaFin: new Date('2026-01-08T00:00:00.000Z'),
        },
      ]),
    ).toBeNull();
  });
});
