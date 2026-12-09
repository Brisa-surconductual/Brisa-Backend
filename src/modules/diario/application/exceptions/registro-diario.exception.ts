import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

export type CodigoRegistroDiario =
  | 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'
  | 'DIARIO_ESTADO_EMOCIONAL_INVALIDO'
  | 'DIARIO_TEXTO_FUERA_DE_LIMITE'
  | 'DIARIO_DESEO_INVALIDO'
  | 'DIARIO_CATALOGO_NO_VIGENTE'
  | 'DIARIO_SUGERENCIA_INVALIDA'
  | 'DIARIO_NO_DISPONIBLE';

const TIPOS = {
  DIARIO_CONSENTIMIENTO_NO_VIGENTE: 'PROHIBIDO',
  DIARIO_ESTADO_EMOCIONAL_INVALIDO: 'SOLICITUD_INVALIDA',
  DIARIO_TEXTO_FUERA_DE_LIMITE: 'SOLICITUD_INVALIDA',
  DIARIO_DESEO_INVALIDO: 'SOLICITUD_INVALIDA',
  DIARIO_CATALOGO_NO_VIGENTE: 'NO_DISPONIBLE',
  DIARIO_SUGERENCIA_INVALIDA: 'CONFLICTO',
  DIARIO_NO_DISPONIBLE: 'NO_DISPONIBLE',
} as const satisfies Record<CodigoRegistroDiario, TipoErrorDominio>;

export class RegistroDiarioException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoRegistroDiario,
    readonly detalle?: { palabras: number; limite: number },
    options?: ErrorOptions,
  ) {
    super(codigo, codigo, detalle, options);
    this.tipo = TIPOS[codigo];
  }
}
