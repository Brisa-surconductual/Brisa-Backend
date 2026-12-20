import { Injectable } from '@nestjs/common';
import { InteraccionesGamificacionPort } from '../../application/ports/interacciones-usuario.port';

/** M-06 todavía no expone sus días con interacción (RF-116): no aporta ninguno. */
@Injectable()
export class InteraccionesGamificacionNoDisponibleAdapter implements InteraccionesGamificacionPort {
  diasConInteraccion(): Promise<string[]> {
    return Promise.resolve([]);
  }

  instantesConInteraccion(): Promise<Date[]> {
    return Promise.resolve([]);
  }
}
