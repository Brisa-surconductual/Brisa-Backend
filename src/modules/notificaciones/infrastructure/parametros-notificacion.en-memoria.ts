import type {
  ParametrosNotificacion,
  TipoParametro,
} from '../domain/parametros.types';
import { PARAMETROS_POR_DEFECTO } from '../domain/policies/parametros.policy';
import { MAXIMO_BLOQUEO_SOS_MINUTOS } from '../domain/policies/bloqueo-sos.policy';
import { ParametrosNotificacionRepository } from '../domain/repositories/parametros-notificacion.repository';

/** Doble de prueba del repositorio. */
export class ParametrosNotificacionEnMemoria extends ParametrosNotificacionRepository {
  private readonly valores = structuredClone(PARAMETROS_POR_DEFECTO);

  obtener() {
    return Promise.resolve(structuredClone(this.valores));
  }

  maximoBloqueoSos(): Promise<number> {
    return Promise.resolve(MAXIMO_BLOQUEO_SOS_MINUTOS);
  }

  actualizar<T extends TipoParametro>(
    _actor: string,
    tipo: T,
    decidir: (vigente: ParametrosNotificacion[T]) => ParametrosNotificacion[T],
  ) {
    // Leer, decidir y escribir sin ceder el turno: es atómico.
    return new Promise<{
      anterior: ParametrosNotificacion[T];
      vigente: ParametrosNotificacion[T];
      actualizadoEn: Date;
    }>((resolver) => {
      const anterior = structuredClone(this.valores[tipo]);
      const vigente = decidir(structuredClone(anterior));
      this.valores[tipo] = structuredClone(vigente);
      resolver({ anterior, vigente, actualizadoEn: new Date() });
    });
  }
}
