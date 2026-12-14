import { Injectable } from '@nestjs/common';
import { GestionarParametrosNotificacionUseCase } from '../../../notificaciones/application/use-cases/gestionar-parametros-notificacion.use-case';
import { ParametrosNotificacionError } from '../../../notificaciones/domain/parametros.types';
import {
  type ParametrosNotificacion,
  ParametrosNotificacionPort,
} from '../../application/ports/parametros-notificacion.port';
import {
  type ActorConfiguracion,
  type CambioConfiguracionAplicado,
  RechazoConfiguracionError,
} from '../../application/ports/rechazo-configuracion';
import type { TipoParametroNotificacion } from '../../domain/enums/tipo-parametro-notificacion.enum';
import type { ValorConfiguracion } from '../../domain/results/valor-configuracion';

/** M08 (RF-137) configura RF-87 a RF-89 delegando todas las reglas en M07. */
@Injectable()
export class M07ParametrosNotificacionAdapter extends ParametrosNotificacionPort {
  constructor(
    private readonly parametros: GestionarParametrosNotificacionUseCase,
  ) {
    super();
  }

  obtenerParametros(): Promise<ParametrosNotificacion> {
    return this.parametros.obtener();
  }

  async actualizarParametro(
    tipo: TipoParametroNotificacion,
    valorNuevo: unknown,
    valorAnteriorEsperado: unknown,
    actor: ActorConfiguracion,
  ): Promise<CambioConfiguracionAplicado<ValorConfiguracion>> {
    try {
      const cambio = await this.parametros.actualizar(
        actor.id_usuario_administrativo,
        tipo,
        valorNuevo,
        valorAnteriorEsperado,
      );
      return {
        valor_anterior: cambio.anterior,
        valor_vigente: cambio.vigente,
        fecha_actualizacion: cambio.actualizadoEn.toISOString(),
      };
    } catch (error) {
      if (error instanceof ParametrosNotificacionError)
        throw new RechazoConfiguracionError(
          error.tipo,
          error.codigo,
          error.mensaje,
        ).conCausa(error);
      // Cualquier otro fallo lo trata M08 como error de guardado.
      throw error;
    }
  }
}
