import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class FechaInicioUsuarioNoRegistradaException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'El usuario no tiene una fecha de inicio registrada en el programa.',
      'FECHA_INICIO_USUARIO_NO_REGISTRADA',
    );
  }
}
