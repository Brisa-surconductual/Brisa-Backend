import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export type EventoSugerenciaDiario =
  | 'CONSUMO_REPORTADO'
  | 'SESION_COMPLETADA'
  | 'NUEVA_UNIDAD_TEMPORAL'
  | 'INACTIVIDAD_3_DIAS';

export type OrigenEvaluacionDiario =
  'LOGIN' | 'REAPERTURA' | 'CHAT' | 'CRONOGRAMA';

export interface OcurrenciaSugerenciaDiario {
  evento: EventoSugerenciaDiario;
  clave: string;
  fecha: Date;
}

export interface PalabraSugeridaDiario {
  palabra: string;
  peso: number | null;
}

export interface NubeSugeridaDiario {
  id_sugerencia: string;
  evento_activacion: EventoSugerenciaDiario;
  categoria: string;
  palabras: string[];
  palabras_detalle: PalabraSugeridaDiario[];
  max_seleccion: number;
}

export type RespuestaSugerenciaDiario =
  | { estado: 'ACEPTADA'; palabras: string[] }
  | { estado: 'IGNORADA'; palabras: null };

export interface SugerenciaRespondidaDiario {
  id_sugerencia: string;
  estado: RespuestaSugerenciaDiario['estado'];
  fecha_respuesta: string;
}

export class SugerenciaDiarioError extends ExcepcionDominio {
  readonly tipo: 'NO_ENCONTRADO' | 'CONFLICTO';

  constructor(
    readonly codigo:
      'DIARIO_SUGERENCIA_INVALIDA' | 'DIARIO_SUGERENCIA_NO_ENCONTRADA',
  ) {
    super(codigo, codigo);
    this.tipo =
      codigo === 'DIARIO_SUGERENCIA_NO_ENCONTRADA'
        ? 'NO_ENCONTRADO'
        : 'CONFLICTO';
  }
}
