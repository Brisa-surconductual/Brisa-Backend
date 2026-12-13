import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const errores = {
  VALOR_UMBRAL_INVALIDO: {
    tipo: 'SOLICITUD_INVALIDA',
    mensaje:
      'El valor ingresado no es válido para este umbral. Verifique el rango permitido.',
  },
  TIPO_UMBRAL_NO_EXISTE: {
    tipo: 'NO_ENCONTRADO',
    mensaje: 'El tipo de umbral seleccionado no existe.',
  },
  CONFLICTO_CONCURRENCIA_UMBRAL: {
    tipo: 'CONFLICTO',
    mensaje: 'El valor del parámetro cambió; recargue y vuelva a intentarlo.',
  },
  ACCESO_DENEGADO: {
    tipo: 'PROHIBIDO',
    mensaje:
      'No tiene permisos para configurar umbrales del módulo de seguimiento.',
  },
} as const satisfies Record<
  string,
  { tipo: TipoErrorDominio; mensaje: string }
>;

export type CodigoParametroSeguimiento = keyof typeof errores;

export class ParametroSeguimientoError extends ExcepcionDominio {
  readonly tipo: (typeof errores)[CodigoParametroSeguimiento]['tipo'];

  constructor(
    readonly codigo: CodigoParametroSeguimiento,
    cause?: unknown,
  ) {
    super(errores[codigo].mensaje, codigo, undefined, { cause });
    this.tipo = errores[codigo].tipo;
  }
}
