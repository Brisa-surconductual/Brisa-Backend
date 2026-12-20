import { exigir } from './reglas-comunes';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface CapituloProps {
  readonly idCapitulo: string;
  readonly fase: FaseNarrativa;
  readonly ordenCapitulo: number;
  readonly fechaCreacion: Date;
  readonly fechaActualizacion: Date;
}

/** RF-105: capítulo global, con posición única dentro de su fase. */
export class Capitulo {
  constructor(readonly datos: CapituloProps) {
    exigir(
      Number.isInteger(datos.ordenCapitulo) && datos.ordenCapitulo > 0,
      'ORDEN_CAPITULO_INVALIDO',
      'El orden del capítulo debe ser un entero positivo.',
    );
  }
}
