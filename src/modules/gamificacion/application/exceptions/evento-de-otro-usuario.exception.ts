import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** RF-119: nadie registra cambios narrativos en nombre de otro usuario. */
export class EventoDeOtroUsuarioException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO';

  constructor() {
    super(
      'No tiene permisos para registrar eventos de auditoría narrativa en nombre de otro usuario.',
      'EVENTO_DE_OTRO_USUARIO',
    );
  }
}
