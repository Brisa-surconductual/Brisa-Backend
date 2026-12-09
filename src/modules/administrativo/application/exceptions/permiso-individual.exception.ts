import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';
import type { AdministrativoDomainException } from '../../domain/exceptions/domain.exception';

const ERRORES_PERMISO_INDIVIDUAL = {
  PARAMETRO_INVALIDO: 'SOLICITUD_INVALIDA',
  PARTICIPANTE_NO_ENCONTRADO: 'NO_ENCONTRADO',
  PERMISO_NO_ENCONTRADO: 'NO_ENCONTRADO',
  PERMISO_YA_VIGENTE: 'CONFLICTO',
  PERMISO_YA_REVOCADO: 'CONFLICTO',
  AUTOCONCESION_NO_PERMITIDA: 'NO_PROCESABLE',
  ROL_INVALIDO_PARA_OPERACION: 'NO_PROCESABLE',
  VIGENCIA_INVALIDA: 'NO_PROCESABLE',
  ERROR_PERSISTENCIA_PERMISOS: 'FALLO_INTERNO',
} as const;

export type CodigoErrorPermisoIndividual =
  keyof typeof ERRORES_PERMISO_INDIVIDUAL;

const esCodigo = (codigo: string): codigo is CodigoErrorPermisoIndividual =>
  codigo in ERRORES_PERMISO_INDIVIDUAL;

/** Errores de otorgamiento, consulta y revocación de permisos individuales (RF-04). */
export class PermisoIndividualException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoErrorPermisoIndividual,
    opciones: { cause?: unknown } = {},
  ) {
    super(codigo, codigo, undefined, { cause: opciones.cause });
    this.tipo = ERRORES_PERMISO_INDIVIDUAL[codigo];
  }

  static desdeDominio(
    error: AdministrativoDomainException,
  ): PermisoIndividualException {
    return new PermisoIndividualException(
      esCodigo(error.codigo) ? error.codigo : 'ERROR_PERSISTENCIA_PERMISOS',
      { cause: error },
    );
  }
}
