import type {
  ResultadoConsolidacion,
  SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';
import { PrismaEfectosSeguimiento } from './prisma-efectos-seguimiento';

export class PrismaEfectosConsolidacionChat extends PrismaEfectosSeguimiento {
  async registrarBitacora(
    solicitud: SolicitudConsolidacion,
    resultado: ResultadoConsolidacion,
  ): Promise<void> {
    const fuente =
      solicitud.origen === 'SOS' ? 'SOS_ACTIVADO' : 'NUEVA_SESION_CHAT';
    const idEvento = 'id_evento' in solicitud ? solicitud.id_evento : null;
    const fallo = resultado.resultado === 'FALLIDA';
    await this.tx.$executeRaw`
      INSERT INTO seguimiento.bitacora_recalculo (
        tipo_proceso, id_usuario, fuente, id_evento_origen, estado,
        detalle_error, revision_tecnica, detalle_consolidacion, fecha_registro
      ) VALUES (
        'CONSOLIDACION_CHAT', ${resultado.id_usuario}::uuid, ${fuente}::seguimiento.fuente_evento_enum,
        ${idEvento}::uuid, ${fallo ? 'FALLIDO' : 'EXITOSO'}::seguimiento.estado_recalculo_enum,
        ${fallo ? 'Se agotaron los reintentos de consolidación.' : null}, ${fallo},
        ${JSON.stringify(resultado)}::jsonb, ${resultado.timestamp}::timestamptz
      )`;
  }

  async quitarPendiente(solicitud: SolicitudConsolidacion): Promise<void> {
    await this.tx.$executeRaw`
      DELETE FROM seguimiento.consolidaciones_chat_pendientes
      WHERE id_sesion = ${solicitud.id_sesion}::uuid AND origen::text = ${solicitud.origen}`;
  }
}
