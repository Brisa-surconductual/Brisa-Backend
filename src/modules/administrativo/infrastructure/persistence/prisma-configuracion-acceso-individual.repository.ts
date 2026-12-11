import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ModalidadAccesoIndividual } from '../../domain/enums/modalidad-acceso-individual.enum';
import {
  ConfiguracionAccesoIndividualRepository,
  ID_CONFIGURACION_ACCESO_INDIVIDUAL,
  PersistenciaAccesoIndividualException,
} from '../../domain/repositories/configuracion-acceso-individual.repository';
import type { ConfiguracionAccesoIndividual } from '../../domain/results/configuracion-acceso-individual';

@Injectable()
export class PrismaConfiguracionAccesoIndividualRepository implements ConfiguracionAccesoIndividualRepository {
  async obtener(
    tx: Prisma.TransactionClient,
    bloquear: boolean,
  ): Promise<ConfiguracionAccesoIndividual> {
    return this.una(
      tx,
      Prisma.sql`
      SELECT c.modalidad::text AS modalidad, c.fecha_actualizacion,
             u.correo_electronico AS correo_actualizador
      FROM administrativo.configuracion_acceso_individual c
      LEFT JOIN usuario.usuarios u ON u.id_usuario = c.actualizado_por
      WHERE c.id_configuracion = ${ID_CONFIGURACION_ACCESO_INDIVIDUAL}::uuid
      ${bloquear ? Prisma.sql`FOR UPDATE OF c` : Prisma.empty}
    `,
    );
  }

  async actualizar(
    tx: Prisma.TransactionClient,
    modalidad: ModalidadAccesoIndividual,
    idUsuario: string,
  ): Promise<ConfiguracionAccesoIndividual> {
    return this.una(
      tx,
      Prisma.sql`
      WITH c AS (
        UPDATE administrativo.configuracion_acceso_individual
        SET modalidad = ${modalidad}::administrativo.modalidad_acceso_individual_enum,
            actualizado_por = ${idUsuario}::uuid,
            fecha_actualizacion = now()
        WHERE id_configuracion = ${ID_CONFIGURACION_ACCESO_INDIVIDUAL}::uuid
        RETURNING *
      )
      SELECT c.modalidad::text AS modalidad, c.fecha_actualizacion,
             u.correo_electronico AS correo_actualizador
      FROM c LEFT JOIN usuario.usuarios u ON u.id_usuario = c.actualizado_por
    `,
    );
  }

  /** Falla cerrado: sin fila no se asume ninguna modalidad. */
  private async una(
    tx: Prisma.TransactionClient,
    consulta: Prisma.Sql,
  ): Promise<ConfiguracionAccesoIndividual> {
    let filas: ConfiguracionAccesoIndividual[];
    try {
      filas = await tx.$queryRaw<ConfiguracionAccesoIndividual[]>(consulta);
    } catch (error) {
      throw new PersistenciaAccesoIndividualException(error);
    }
    if (!filas[0]) throw new PersistenciaAccesoIndividualException();
    return filas[0];
  }
}
