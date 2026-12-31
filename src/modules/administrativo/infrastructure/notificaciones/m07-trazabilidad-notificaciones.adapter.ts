import { Injectable } from '@nestjs/common';
import { TotalesNotificacionesPort } from '../../../notificaciones/application/ports/totales-notificaciones.port';
import {
  type PeriodoTrazabilidad,
  type TotalesTrazabilidad,
  TrazabilidadNotificacionesPort,
} from '../../application/ports/trazabilidad-notificaciones.port';

/** M08 (RF-165) lee los totales sin tocar el historial de M07. */
@Injectable()
export class M07TrazabilidadNotificacionesAdapter extends TrazabilidadNotificacionesPort {
  constructor(private readonly totales: TotalesNotificacionesPort) {
    super();
  }

  consultarTotales(periodo: PeriodoTrazabilidad): Promise<TotalesTrazabilidad> {
    return this.totales.consultar(periodo);
  }
}
