import { exigir } from './reglas-comunes';
import { EstadoMapeo } from '../enums/estado-mapeo.enum';

export interface MapeoCapituloProps {
  readonly idMapeo: string;
  readonly idCronograma: string;
  readonly idUnidadTemporal: string;
  readonly idCapitulo: string;
  readonly ordenEjecucion: number;
  readonly estado: EstadoMapeo;
  readonly fechaCreacion: Date;
  readonly fechaActualizacion: Date;
}

/** RF-121: capítulo de una unidad con historia; 1:1 dentro de cada cronograma. */
export class MapeoCapitulo {
  constructor(readonly datos: MapeoCapituloProps) {
    exigir(
      Number.isInteger(datos.ordenEjecucion) && datos.ordenEjecucion > 0,
      'ORDEN_INVALIDO',
      'El orden de ejecución debe ser un entero positivo.',
    );
  }
}
