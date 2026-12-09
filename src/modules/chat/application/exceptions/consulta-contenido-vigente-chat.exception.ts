import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsultaContenidoVigenteChatException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible consultar el contenido vigente para el chat.',
      'CONSULTA_CONTENIDO_VIGENTE_CHAT',
      cause,
    );
  }
}
