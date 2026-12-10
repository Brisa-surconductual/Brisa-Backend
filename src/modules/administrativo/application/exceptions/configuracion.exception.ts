import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';
import type { RechazoConfiguracionError } from '../ports/rechazo-configuracion';

/** Mensaje de RF-137 para un intento de configuración por usuario. */
export const MENSAJE_SOLO_GLOBAL_NOTIFICACIONES =
  'Los parámetros del módulo de notificaciones son de configuración global y no admiten valores diferenciados por usuario.';

export const MENSAJE_SOLO_GLOBAL_UMBRALES =
  'Los umbrales del módulo de seguimiento son de configuración global y no admiten valores diferenciados por usuario.';

const ERRORES_CONFIGURACION = {
  CONFIGURACION_SOLO_GLOBAL: 'SOLICITUD_INVALIDA',
  CONFIGURACION_MODIFICADA: 'CONFLICTO',
  TIPO_UMBRAL_INEXISTENTE: 'NO_ENCONTRADO',
  TIPO_PARAMETRO_INEXISTENTE: 'NO_ENCONTRADO',
  M05_NO_DISPONIBLE: 'NO_DISPONIBLE',
  M07_NO_DISPONIBLE: 'NO_DISPONIBLE',
  ERROR_GUARDAR_UMBRAL: 'FALLO_INTERNO',
  ERROR_GUARDAR_PARAMETRO: 'FALLO_INTERNO',
} as const;

export type CodigoErrorConfiguracion = keyof typeof ERRORES_CONFIGURACION;

/**
 * Errores de la configuración global de M05 y M07 (RF-136, RF-137), con cuerpo
 * `{ status, codigo, mensaje }`.
 */
export class ConfiguracionException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: string,
    tipo: TipoErrorDominio,
    mensaje: string | undefined,
    opciones: { cause?: unknown } = {},
  ) {
    super(mensaje ?? codigo, codigo, undefined, { cause: opciones.cause });
    this.mensajePersonalizado = mensaje;
    this.tipo = tipo;
  }

  readonly mensajePersonalizado?: string;

  static de(
    codigo: CodigoErrorConfiguracion,
    opciones: { mensaje?: string; cause?: unknown } = {},
  ): ConfiguracionException {
    const tipo = ERRORES_CONFIGURACION[codigo];
    return new ConfiguracionException(codigo, tipo, opciones.mensaje, opciones);
  }

  /** Reenvía tal cual el rechazo de validación de M05 o M07. */
  static desdeRechazo(rechazo: RechazoConfiguracionError) {
    return new ConfiguracionException(
      rechazo.codigo,
      rechazo.tipo,
      rechazo.mensaje,
      { cause: rechazo },
    );
  }
}
