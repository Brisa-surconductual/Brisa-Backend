import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';
import { Capitulo } from './capitulo.entity';

describe('Capitulo (RF-105)', () => {
  const con = (ordenCapitulo: number) => () =>
    new Capitulo({
      idCapitulo: 'c',
      fase: FaseNarrativa.INICIO,
      ordenCapitulo,
      fechaCreacion: new Date(),
      fechaActualizacion: new Date(),
    });
  it('exige un orden entero positivo', () => {
    expect(codigoDe(con(1))).toBeUndefined();
    expect(codigoDe(con(0))).toBe('ORDEN_CAPITULO_INVALIDO');
    expect(codigoDe(con(1.5))).toBe('ORDEN_CAPITULO_INVALIDO');
  });
});
