import type { Prisma } from '@prisma/client';
import type {
  FuenteConsolidacion,
  ResultadoConsolidacion,
  SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';
import type {
  DeteccionCravingPort,
  SenalCraving,
} from '../../application/ports/deteccion-craving.port';
import type { RecalculoPort } from '../../application/ports/recalculo.port';

export class PrismaEfectosConsolidacionChat
  implements DeteccionCravingPort, RecalculoPort
{
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async evaluar(senal: SenalCraving): Promise<void> {
    const [episodio] = await this.tx.$queryRaw<
      { r_id_alerta: string | null }[]
    >`
      SELECT * FROM seguimiento.fn_registrar_episodio_craving(
        ${senal.idUsuario}::uuid, ${senal.origen}::seguimiento.origen_episodio_enum,
        ${senal.idSesion}::uuid, ${senal.nivelOriginal}::numeric, ${senal.fecha}::timestamptz
      )`;
    if (!episodio) throw new Error('RF-63 no confirmó la evaluación.');
  }

  async encolar(
    idUsuario: string,
    fuente: FuenteConsolidacion,
    idSesion: string,
  ): Promise<void> {
    await this.tx.$queryRaw`
      SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(
        ${idUsuario}::uuid, ${fuente}::seguimiento.fuente_evento_enum, ${idSesion}::uuid
      )`;
  }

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
