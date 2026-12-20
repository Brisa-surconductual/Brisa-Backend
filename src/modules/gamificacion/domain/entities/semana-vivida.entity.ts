import { exigir } from './reglas-comunes';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';

export interface SemanaVividaProps {
  readonly idSemana: string;
  readonly idUsuario: string;
  readonly idCapitulo: string;
  readonly idContenido: string;
  readonly idUnidadTemporal: string | null;
  readonly etapa: EtapaBrisa;
  readonly expresion: ExpresionBrisa;
  readonly accesorios: readonly string[];
  readonly idVersionEscenario: string;
  readonly fechaInicio: Date;
  readonly fechaCompletado: Date | null;
}

/** RF-104 / RF-107: versión y apariencia que el estudiante vivió esa semana. */
export class SemanaVivida {
  constructor(readonly datos: SemanaVividaProps) {
    exigir(
      datos.fechaCompletado === null ||
        datos.fechaCompletado >= datos.fechaInicio,
      'PERIODO_INVALIDO',
      'Una semana no se completa antes de empezar.',
    );
  }
}
