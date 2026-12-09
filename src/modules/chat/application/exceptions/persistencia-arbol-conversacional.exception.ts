import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class PersistenciaArbolConversacionalException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible gestionar el árbol conversacional en este momento. Intente nuevamente más tarde.',
      'PERSISTENCIA_ARBOL_CONVERSACIONAL',
      cause,
    );
  }
}
