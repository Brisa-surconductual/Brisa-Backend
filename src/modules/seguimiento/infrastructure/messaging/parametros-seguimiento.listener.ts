import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ACTUALIZAR_PARAMETRO_SEGUIMIENTO,
  LISTAR_PARAMETROS_SEGUIMIENTO,
  OBTENER_PARAMETRO_SEGUIMIENTO,
  type SolicitudesParametrosSeguimiento,
} from '../../application/ports/solicitudes-parametros-seguimiento';
import { ActualizarParametroSeguimientoUseCase } from '../../application/use-cases/actualizar-parametro-seguimiento.use-case';
import { ConsultarParametrosSeguimientoUseCase } from '../../application/use-cases/consultar-parametros-seguimiento.use-case';

@Injectable()
export class ParametrosSeguimientoListener {
  constructor(
    private readonly consultar: ConsultarParametrosSeguimientoUseCase,
    private readonly actualizar: ActualizarParametroSeguimientoUseCase,
  ) {}

  @OnEvent(LISTAR_PARAMETROS_SEGUIMIENTO, { suppressErrors: false })
  listar() {
    return this.consultar.listar();
  }

  @OnEvent(OBTENER_PARAMETRO_SEGUIMIENTO, { suppressErrors: false })
  obtener(tipo: string) {
    return this.consultar.obtener(tipo);
  }

  @OnEvent(ACTUALIZAR_PARAMETRO_SEGUIMIENTO, { suppressErrors: false })
  guardar(
    ...argumentos: SolicitudesParametrosSeguimiento[typeof ACTUALIZAR_PARAMETRO_SEGUIMIENTO]['argumentos']
  ) {
    return this.actualizar.execute(...argumentos);
  }
}
