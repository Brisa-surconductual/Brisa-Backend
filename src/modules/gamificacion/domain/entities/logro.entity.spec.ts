import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoLogro } from '../enums/estado-logro.enum';
import { Logro } from './logro.entity';

describe('Logro (RF-115)', () => {
  it('no queda activo sin versión vigente', () => {
    expect(
      codigoDe(
        () =>
          new Logro({
            idLogro: 'l',
            estado: EstadoLogro.BORRADOR,
            idVersionVigente: null,
            fechaCreacion: new Date(),
            fechaActualizacion: new Date(),
          }),
      ),
    ).toBeUndefined();
    expect(
      codigoDe(
        () =>
          new Logro({
            idLogro: 'l',
            estado: EstadoLogro.ACTIVO,
            idVersionVigente: null,
            fechaCreacion: new Date(),
            fechaActualizacion: new Date(),
          }),
      ),
    ).toBe('PUBLICACION_SIN_VERSION');
  });
});
