import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoMapeo } from '../enums/estado-mapeo.enum';
import { MapeoCapitulo } from './mapeo-capitulo.entity';

const con = (ordenEjecucion: number) => () =>
  new MapeoCapitulo({
    idMapeo: 'm',
    idCronograma: 'c',
    idUnidadTemporal: 'u',
    idCapitulo: 'k',
    ordenEjecucion,
    estado: EstadoMapeo.BORRADOR,
    fechaCreacion: new Date(),
    fechaActualizacion: new Date(),
  });

describe('MapeoCapitulo (RF-121)', () => {
  it('exige un orden de ejecución positivo', () => {
    expect(codigoDe(con(1))).toBeUndefined();
    expect(codigoDe(con(0))).toBe('ORDEN_INVALIDO');
  });
});
