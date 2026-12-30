import { Injectable } from '@nestjs/common';
import { GestionarBancoMensajesUseCase } from '../../../notificaciones/application/use-cases/gestionar-banco-mensajes.use-case';
import { TerminosNotificacionPort } from '../../application/ports/terminos-notificacion.port';

@Injectable()
export class M07TerminosNotificacionAdapter implements TerminosNotificacionPort {
  constructor(private readonly banco: GestionarBancoMensajesUseCase) {}

  async consultar() {
    return (await this.banco.obtenerTerminos()).terminos;
  }
}
