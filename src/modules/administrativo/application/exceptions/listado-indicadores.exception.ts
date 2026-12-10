import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const ERRORES_LISTADO_INDICADORES = {
  PARAMETRO_INVALIDO: 'SOLICITUD_INVALIDA',
  COHORTE_NO_ENCONTRADA: 'NO_ENCONTRADO',
  M05_NO_DISPONIBLE: 'NO_DISPONIBLE',
  ERROR_LISTADO_INDICADORES: 'FALLO_INTERNO',
} as const;

export type CodigoErrorListadoIndicadores =
  keyof typeof ERRORES_LISTADO_INDICADORES;

/** Errores del listado de indicadores de participantes (RF-142), con cuerpo `{ status, codigo, mensaje }`. */
export class ListadoIndicadoresException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;
  readonly mensajePersonalizado?: string;

  constructor(
    readonly codigo: CodigoErrorListadoIndicadores,
    opciones: { mensaje?: string; cause?: unknown } = {},
  ) {
    super(opciones.mensaje ?? codigo, codigo, undefined, {
      cause: opciones.cause,
    });
    this.mensajePersonalizado = opciones.mensaje;
    this.tipo = ERRORES_LISTADO_INDICADORES[codigo];
  }
}
