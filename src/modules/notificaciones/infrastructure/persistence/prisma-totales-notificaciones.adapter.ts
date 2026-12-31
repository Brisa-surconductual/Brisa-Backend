import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  type PeriodoTotales,
  TotalesNotificacionesPort,
} from '../../application/ports/totales-notificaciones.port';
import { diaColombia } from '../../domain/policies/motor-envio.policy';
import {
  type TotalesNotificaciones,
  totalizarNotificaciones,
} from '../../domain/policies/totales-notificaciones.policy';

// Mediodía de Colombia: cae sin ambigüedad dentro del día pedido.
const dia = (fecha: string) => diaColombia(new Date(`${fecha}T12:00:00-05:00`));

@Injectable()
export class PrismaTotalesNotificacionesAdapter extends TotalesNotificacionesPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async consultar({
    fecha_inicio,
    fecha_fin,
  }: PeriodoTotales): Promise<TotalesNotificaciones> {
    // Una sola consulta: los tres desgloses salen de la misma foto.
    const grupos = await this.prisma.historial.groupBy({
      by: ['estado_entrega', 'causa', 'tipo_mensaje'],
      where: {
        creado_en: { gte: dia(fecha_inicio).inicio, lt: dia(fecha_fin).fin },
      },
      _count: { _all: true },
    });
    return totalizarNotificaciones(
      grupos.map((grupo) => ({
        estado: grupo.estado_entrega,
        causa: grupo.causa,
        tipo: grupo.tipo_mensaje,
        cantidad: grupo._count._all,
      })),
    );
  }
}
