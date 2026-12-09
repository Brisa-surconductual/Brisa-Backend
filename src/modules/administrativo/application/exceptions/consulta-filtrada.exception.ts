import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const errores = {
  RANGO_FECHAS_INVALIDO: 'SOLICITUD_INVALIDA',
  FILTRO_MODALIDAD_INVALIDO: 'SOLICITUD_INVALIDA',
  VISTA_OBJETIVO_INVALIDA: 'SOLICITUD_INVALIDA',
  UNIDAD_TEMPORAL_NO_ENCONTRADA: 'NO_ENCONTRADO',
  COHORTES_INSUFICIENTES: 'SOLICITUD_INVALIDA',
  LIMITE_COHORTES_EXCEDIDO: 'SOLICITUD_INVALIDA',
  COHORTES_INVALIDAS: 'SOLICITUD_INVALIDA',
  COHORTE_NO_ENCONTRADA: 'NO_ENCONTRADO',
  INDICADORES_INVALIDOS: 'SOLICITUD_INVALIDA',
  COHORTES_SIN_INDICADORES: 'NO_PROCESABLE',
  ERROR_CONSULTA_FILTRADA: 'FALLO_INTERNO',
} as const;

export class ConsultaFiltradaException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(codigo: keyof typeof errores) {
    super(codigo, codigo);
    this.tipo = errores[codigo];
  }
}
