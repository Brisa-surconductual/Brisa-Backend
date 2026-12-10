import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';
import type { AdministrativoDomainException } from '../../domain/exceptions/domain.exception';

const ERRORES_GESTION_ALERTA = {
  ALERTA_NO_ENCONTRADA: 'NO_ENCONTRADO',
  ALERTA_YA_ATENDIDA: 'CONFLICTO',
  ALERTA_NO_ACTIVA: 'CONFLICTO',
  MOTIVO_INVALIDO: 'NO_PROCESABLE',
  COHORTE_NO_ENCONTRADA: 'NO_ENCONTRADO',
  M05_NO_DISPONIBLE: 'NO_DISPONIBLE',
  ERROR_TRANSACCION: 'FALLO_INTERNO',
} as const;

export type CodigoErrorGestionAlerta = keyof typeof ERRORES_GESTION_ALERTA;

const esCodigo = (codigo: string): codigo is CodigoErrorGestionAlerta =>
  codigo in ERRORES_GESTION_ALERTA;

/**
 * Errores de la bandeja de alertas pendientes (RF-146) y de "marcar alerta
 * como atendida" (RF-147), con cuerpo `{ status, codigo, mensaje }`.
 */
export class GestionAlertaException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoErrorGestionAlerta,
    opciones: { cause?: unknown } = {},
  ) {
    super(codigo, codigo, undefined, { cause: opciones.cause });
    this.tipo = ERRORES_GESTION_ALERTA[codigo];
  }

  static desdeDominio(
    error: AdministrativoDomainException,
  ): GestionAlertaException {
    return new GestionAlertaException(
      esCodigo(error.codigo) ? error.codigo : 'ERROR_TRANSACCION',
      { cause: error },
    );
  }
}
