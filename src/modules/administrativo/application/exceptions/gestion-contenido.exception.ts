import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const erroresGestionContenido = {
  MENSAJE_INCOMPLETO: 'SOLICITUD_INVALIDA',
  MENSAJE_NO_ENCONTRADO: 'NO_ENCONTRADO',
  TERMINOS_RESTRINGIDOS: 'SOLICITUD_INVALIDA',
  LISTA_TERMINOS_INVALIDA: 'SOLICITUD_INVALIDA',
  LISTA_TERMINOS_NO_CONFIGURADA: 'NO_ENCONTRADO',
  CAPITULO_INCOMPLETO: 'SOLICITUD_INVALIDA',
  CAPITULO_NO_ENCONTRADO: 'NO_ENCONTRADO',
  CAPITULO_EN_USO: 'CONFLICTO',
  ORDEN_CAPITULO_DUPLICADO: 'CONFLICTO',
  ARQUITECTURA_NARRATIVA_INVALIDA: 'NO_PROCESABLE',
  CAPITULO_SIN_UNIDAD_TEMPORAL: 'NO_PROCESABLE',
  LOGRO_INCOMPLETO: 'SOLICITUD_INVALIDA',
  LOGRO_NO_ENCONTRADO: 'NO_ENCONTRADO',
  REFERENCIA_NARRATIVA_INVALIDA: 'NO_PROCESABLE',
  RECURSO_VISUAL_INVALIDO: 'NO_PROCESABLE',
  REGLA_NIVEL_INCOMPLETA: 'SOLICITUD_INVALIDA',
  PARAMETRO_INVALIDO: 'SOLICITUD_INVALIDA',
  MODULO_NOTIFICACIONES_NO_DISPONIBLE: 'NO_DISPONIBLE',
  MODULO_NARRATIVO_NO_DISPONIBLE: 'NO_DISPONIBLE',
} as const;

export type CodigoGestionContenido = keyof typeof erroresGestionContenido;

export class GestionContenidoException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(codigo: CodigoGestionContenido, terminosDetectados?: string[]) {
    super(
      codigo,
      codigo,
      codigo === 'TERMINOS_RESTRINGIDOS'
        ? (terminosDetectados ?? [])
        : undefined,
    );
    this.tipo = erroresGestionContenido[codigo];
  }
}
