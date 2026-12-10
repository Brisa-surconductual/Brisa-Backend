import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class contenidoCronogramadoEstadoInavilitadoParaEliminacionException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor(estado: string) {
    super(
      `El contenido psicoeducativo se encuentra en estado ${estado} y no puede ser eliminado.`,
      'CONTENIDO_CRONOGRAMADO_ESTADO_INAVILITADO_PARA_ELIMINACION',
    );
  }
}
