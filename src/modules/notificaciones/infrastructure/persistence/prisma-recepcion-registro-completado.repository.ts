import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { EventoRegistroCompletado } from '../../../../shared/application/contracts/registro-completado';
import {
  RecepcionRegistroCompletadoRepository,
  RecepcionRegistroNoDisponibleException,
} from '../../domain/repositories/recepcion-registro-completado.repository';

@Injectable()
export class PrismaRecepcionRegistroCompletadoRepository implements RecepcionRegistroCompletadoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async reservar(
    evento: EventoRegistroCompletado,
    idReserva: string,
  ): Promise<boolean> {
    const insertadas = await this.escribir(this.prisma.$executeRaw`
      INSERT INTO notificaciones.registros_completados_recibidos
        (id_evento_registro, id_usuario_estudiante, fecha_registro_completo, id_reserva, reserva_hasta)
      VALUES (${evento.id_evento_registro}::uuid, ${evento.id_usuario_estudiante}::uuid,
              ${evento.fecha_registro_completo}::timestamptz, ${idReserva}::uuid,
              clock_timestamp() + interval '5 minutes')
      ON CONFLICT DO NOTHING`);
    if (insertadas === 1) return true;

    // Ambas claves únicas pueden competir durante la primera recepción.
    // Solo se reclama nuevamente una reserva liberada o vencida del mismo evento.
    const reservadas = await this.escribir(this.prisma.$executeRaw`
      UPDATE notificaciones.registros_completados_recibidos
      SET id_reserva = ${idReserva}::uuid, reserva_hasta = clock_timestamp() + interval '5 minutes'
      WHERE id_evento_registro = ${evento.id_evento_registro}::uuid
        AND id_usuario_estudiante = ${evento.id_usuario_estudiante}::uuid
        AND procesado_en IS NULL
        AND (reserva_hasta IS NULL OR reserva_hasta <= clock_timestamp())`);
    return reservadas === 1;
  }

  async completar(idEvento: string, idReserva: string): Promise<void> {
    const actualizadas = await this.escribir(this.prisma.$executeRaw`
      UPDATE notificaciones.registros_completados_recibidos
      SET procesado_en = clock_timestamp(), id_reserva = NULL, reserva_hasta = NULL
      WHERE id_evento_registro = ${idEvento}::uuid AND id_reserva = ${idReserva}::uuid`);
    if (actualizadas !== 1)
      throw new RecepcionRegistroNoDisponibleException(
        new Error('La reserva del evento ya no es válida.'),
      );
  }

  async liberar(idEvento: string, idReserva: string): Promise<void> {
    await this.escribir(this.prisma.$executeRaw`
      UPDATE notificaciones.registros_completados_recibidos
      SET id_reserva = NULL, reserva_hasta = NULL
      WHERE id_evento_registro = ${idEvento}::uuid AND id_reserva = ${idReserva}::uuid`);
  }

  private async escribir(escritura: Promise<number>): Promise<number> {
    try {
      return await escritura;
    } catch (cause) {
      throw new RecepcionRegistroNoDisponibleException(cause);
    }
  }
}
