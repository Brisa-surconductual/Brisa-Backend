import { Injectable } from '@nestjs/common';
import {
  type ParametrosNotificacion,
  ParametrosNotificacionError,
  type TipoParametro,
} from '../../domain/parametros.types';
import {
  mismoValor,
  validarParametro,
} from '../../domain/policies/parametros.policy';
import { ParametrosNotificacionRepository } from '../../domain/repositories/parametros-notificacion.repository';

/** Configuración de RF-87, RF-88 y RF-89. El motor de envío la consultará. */
@Injectable()
export class GestionarParametrosNotificacionUseCase {
  constructor(private readonly parametros: ParametrosNotificacionRepository) {}

  obtener(): Promise<ParametrosNotificacion> {
    return this.parametros.obtener();
  }

  maximoBloqueoSos(): Promise<number> {
    return this.parametros.maximoBloqueoSos();
  }

  /** Solo cambia si quien guarda vio el valor que sigue vigente. */
  actualizar<T extends TipoParametro>(
    actor: string,
    tipo: T,
    nuevo: unknown,
    anteriorEsperado: unknown,
  ) {
    return this.parametros.actualizar(actor, tipo, (vigente) => {
      if (!mismoValor(vigente, anteriorEsperado))
        throw new ParametrosNotificacionError(
          'CONFIGURACION_MODIFICADA',
          'El valor cambió desde que lo consultó. Recargue y vuelva a intentarlo.',
        );
      return validarParametro(tipo, nuevo);
    });
  }
}
