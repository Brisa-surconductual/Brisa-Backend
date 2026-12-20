import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { PeriodoDesactivacion } from './periodo-desactivacion.entity';

describe('PeriodoDesactivacion (RF-120)', () => {
  const con = (fechaFin: Date | null) => () =>
    new PeriodoDesactivacion({
      idPeriodo: 'p',
      idUsuario: 'u',
      fechaInicio: new Date('2026-01-08'),
      fechaFin,
    });
  it('no termina antes de empezar', () => {
    expect(codigoDe(con(null))).toBeUndefined();
    expect(codigoDe(con(new Date('2026-01-01')))).toBe('PERIODO_INVALIDO');
  });
});
