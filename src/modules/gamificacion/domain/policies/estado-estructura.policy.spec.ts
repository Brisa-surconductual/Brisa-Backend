import { EstadoEstructura } from '../enums/estado-estructura.enum';
import {
  CapituloBloqueadoException,
  CapituloEnUsoException,
} from '../exceptions/estructura-narrativa.exceptions';
import {
  calcularEstadoEstructura,
  exigirModificable,
} from './estado-estructura.policy';

describe('Estado de la estructura narrativa (RF-105)', () => {
  it.each([
    [false, false, EstadoEstructura.DEFINIDO],
    [false, true, EstadoEstructura.BLOQUEADO_PARA_EDICION],
    [true, false, EstadoEstructura.EN_USO],
    // Lo ya completado pesa más que la publicación.
    [true, true, EstadoEstructura.EN_USO],
  ])('completado=%s publicado=%s → %s', (completado, publicado, estado) => {
    expect(calcularEstadoEstructura({ completado, publicado })).toBe(estado);
  });

  it('solo deja modificar un capítulo definido', () => {
    expect(() => exigirModificable(EstadoEstructura.DEFINIDO)).not.toThrow();
    expect(() => exigirModificable(EstadoEstructura.EN_USO)).toThrow(
      CapituloEnUsoException,
    );
    expect(() =>
      exigirModificable(EstadoEstructura.BLOQUEADO_PARA_EDICION),
    ).toThrow(CapituloBloqueadoException);
  });
});
