import { randomUUID } from 'node:crypto';
import type {
  EventoGraduacionSimbolica,
  GraduacionSilenciada,
} from '../../src/shared/application/contracts/graduacion-simbolica';
import type { GraduacionSimbolicaPort } from '../../src/modules/gamificacion/application/ports/graduacion-simbolica.port';

/** Simula el evento que emitirá el cierre narrativo de M06 con el adaptador real. */
export class SimuladorEventoGraduacion {
  constructor(private readonly puerto: GraduacionSimbolicaPort) {}

  crear(idUsuario: string): EventoGraduacionSimbolica {
    return {
      id_usuario: idUsuario,
      id_evento_graduacion: randomUUID(),
      fecha_graduacion: new Date().toISOString(),
    };
  }

  emitir(evento: EventoGraduacionSimbolica): Promise<GraduacionSilenciada> {
    return this.puerto.avisarGraduacion(evento);
  }
}
