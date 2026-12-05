export type CodigoRegistroDiario =
  | 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'
  | 'DIARIO_ESTADO_EMOCIONAL_INVALIDO'
  | 'DIARIO_TEXTO_FUERA_DE_LIMITE'
  | 'DIARIO_DESEO_INVALIDO'
  | 'DIARIO_CATALOGO_NO_VIGENTE'
  | 'DIARIO_SUGERENCIA_INVALIDA'
  | 'DIARIO_NO_DISPONIBLE';

export class RegistroDiarioException extends Error {
  constructor(
    readonly codigo: CodigoRegistroDiario,
    readonly detalle?: { palabras: number; limite: number },
    options?: ErrorOptions,
  ) {
    super(codigo, options);
  }
}
