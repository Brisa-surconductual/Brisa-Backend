import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ModuloConsultaContenidoNoAutorizadoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'El módulo no está autorizado para consultar la disponibilidad de contenido.',
      'MODULO_CONSULTA_CONTENIDO_NO_AUTORIZADO',
    );
  }
}
