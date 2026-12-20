import { exigir, exigirVersion, tieneTexto } from './reglas-comunes';
import { CondicionLogro } from '../enums/condicion-logro.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface LogroVersionProps {
  readonly idVersion: string;
  readonly idLogro: string;
  readonly version: number;
  readonly nombre: string;
  readonly descripcion: string | null;
  readonly condicion: CondicionLogro | null;
  readonly idCapitulo: string | null;
  readonly fase: FaseNarrativa | null;
  readonly idVersionRecurso: string | null;
  readonly creadoPor: string;
  readonly fechaCreacion: Date;
}

/** RF-115: versión de un logro del catálogo. */
export class LogroVersion {
  constructor(readonly datos: LogroVersionProps) {
    exigirVersion(datos.version);
    exigir(
      tieneTexto(datos.nombre),
      'TEXTO_VACIO',
      'El nombre es obligatorio.',
    );
    exigir(
      (datos.idCapitulo === null ||
        datos.condicion === CondicionLogro.CAPITULO_COMPLETADO) &&
        (datos.fase === null ||
          datos.condicion === CondicionLogro.FASE_ALCANZADA),
      'CONDICION_INCOHERENTE',
      'El capítulo o la fase no corresponden a la condición.',
    );
  }
}
