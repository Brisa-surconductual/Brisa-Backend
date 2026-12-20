import { exigir } from './reglas-comunes';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface FaseProps {
  readonly codigo: FaseNarrativa;
  readonly orden: number;
}

/** RF-105: las tres fases fijas, en orden. */
export class Fase {
  constructor(readonly datos: FaseProps) {
    exigir(
      datos.orden === Object.values(FaseNarrativa).indexOf(datos.codigo) + 1,
      'ORDEN_FASE_INVALIDO',
      'El orden de las fases es inicio, desarrollo y cierre.',
    );
  }
}
