import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  VistaCohortePort,
  type ModalidadCohorte,
  type SnapshotCohorte,
} from '../../application/ports/vista-cohorte.port';

@Injectable()
export class PrismaVistaCohorteRepository implements VistaCohortePort {
  constructor(private readonly prisma: PrismaService) {}

  obtener(
    idCohorte: string,
    modalidad: ModalidadCohorte | undefined,
    incluirCohorteInactiva: boolean,
  ): Promise<SnapshotCohorte[]> {
    return this.prisma.$queryRaw<SnapshotCohorte[]>`
      SELECT v.id_unidad_temporal AS "idUnidad", v.id_ultima_unidad_transcurrida AS "ultimaUnidadTranscurrida",
        v.total_participantes AS "totalParticipantes", v.total_sin_participacion AS "totalSinParticipacion",
        v.distribucion_niveles AS niveles,
        v.adherencia_promedio::float8 AS adherencia, v.craving_promedio::float8 AS craving,
        v.alertas_pendientes AS alertas, v.alertas_generadas AS "alertasGeneradas",
        v.timestamp_calculo AS fecha, v.tiene_datos AS "tieneDatos"
      FROM seguimiento.vista_cohorte v
      JOIN administrativo.cohortes c USING (id_cohorte)
      LEFT JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = v.id_unidad_temporal
      WHERE v.id_cohorte = ${idCohorte}::uuid AND c.fecha_eliminacion IS NULL
        AND (c.estado = 'ACTIVA' OR (${incluirCohorteInactiva} AND c.estado = 'INACTIVA'))
        AND v.modalidad IS NOT DISTINCT FROM ${modalidad ?? null}::chat.modalidad_enum
      ORDER BY u.orden_unidad NULLS FIRST, v.id_unidad_temporal`;
  }

  async actualizarProgramada(): Promise<number> {
    const [resultado] = await this.prisma.$queryRaw<{ total: number }[]>`
      SELECT seguimiento.fn_programar_vista_cohorte() AS total`;
    return resultado.total;
  }

  async actualizarPorUsuario(idUsuario: string): Promise<number> {
    const [resultado] = await this.prisma.$queryRaw<{ total: number }[]>`
      SELECT seguimiento.fn_actualizar_vista_cohorte_usuario(${idUsuario}::uuid) AS total`;
    return resultado.total;
  }
}
