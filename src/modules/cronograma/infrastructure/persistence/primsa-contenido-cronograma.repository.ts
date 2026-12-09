import { ReglaOperacionCronogramaException } from '../../application/exceptions/errores-operacion-cronograma';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ContenidoCronogramaRepository } from '../../domain/repositories/contenido-cronograma.repository';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ContenidoCronograma } from '../../domain/entities/contenido-cronograma.entity';
import { ContenidoCronogramaMapper } from '../mappers/contenido-cronograma.mapper';
import { AsignacionOrden } from '../../application/service/reordenar-contenido-temporal.service';

@Injectable()
export class PrismaContenidoCronogramaRepository implements ContenidoCronogramaRepository {
  constructor(private readonly prisma: PrismaService) {}
  async obtenerContenidosConRecursosPorUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<any[]> {
    const relaciones = await this.prisma.contenidos_cronograma.findMany({
      where: { id_unidad_temporal },
      orderBy: { orden_contenido: 'asc' }, // Ordenamos por el campo de la tabla intermedia
      include: {
        // Unimos con la tabla contenido
        contenidos: {
          include: {
            // Unimos con la tabla recursos_contenido
            recursos_contenido: true,
          },
        },
      },
    });

    return relaciones;
  }

  async existeContenidoParaUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<boolean> {
    return this.prisma.contenidos_cronograma
      .count({
        where: { id_unidad_temporal },
      })
      .then((count) => count > 0);
  }

  async contarPorUnidadesTemporales(
    idsUnidades: string[],
  ): Promise<Map<string, number>> {
    if (idsUnidades.length === 0) return new Map();

    // Una sola consulta agregada para todas las unidades (evita N+1).
    const grupos = await this.prisma.contenidos_cronograma.groupBy({
      by: ['id_unidad_temporal'],
      where: { id_unidad_temporal: { in: idsUnidades } },
      _count: { _all: true },
    });

    return new Map(
      grupos.map((grupo) => [grupo.id_unidad_temporal, grupo._count._all]),
    );
  }

  async eliminar(id_contenido_cronograma: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.asegurarAsociacionEditable(tx, id_contenido_cronograma);
      await tx.contenidos_cronograma.deleteMany({
        where: { id_contenido_cronograma },
      });
    });
  }

  async crearConReordenamiento(
    contenidoCronograma: ContenidoCronograma,
    reordenamientoHermanas: AsignacionOrden[],
  ): Promise<ContenidoCronograma> {
    await this.prisma.$transaction(async (tx) => {
      // Un contenido se programa a lo sumo una vez por cronograma; el
      // trigger de la base asigna el mismo id_cronograma.
      const idCronograma = await this.asegurarUnidadEditable(
        tx,
        contenidoCronograma.id_unidad_temporal,
      );
      for (const asignacion of reordenamientoHermanas) {
        await tx.contenidos_cronograma.update({
          where: {
            id_contenido_cronograma: asignacion.id_contenido_cronograma,
          },
          data: { orden_contenido: -asignacion.orden_contenido },
        });
      }

      await tx.contenidos_cronograma.create({
        data: {
          ...ContenidoCronogramaMapper.toPrisma(contenidoCronograma),
          id_cronograma: idCronograma,
        },
      });

      for (const asignacion of reordenamientoHermanas) {
        await tx.contenidos_cronograma.update({
          where: {
            id_contenido_cronograma: asignacion.id_contenido_cronograma,
          },
          data: { orden_contenido: asignacion.orden_contenido },
        });
      }
    });

    return contenidoCronograma;
  }

  obtenerPorIdContenido(
    id_contenido: string,
  ): Promise<ContenidoCronograma | null> {
    // Un contenido puede estar programado en varios cronogramas (uno por
    // cronograma): se devuelve la programación más antigua.
    return this.prisma.contenidos_cronograma
      .findFirst({
        where: { id_contenido },
        orderBy: [
          { fecha_creacion: 'asc' },
          { id_contenido_cronograma: 'asc' },
        ],
      })
      .then((contenido) => (contenido ? this.aDominio(contenido) : null));
  }

  obtenerPorIdContenidoEnCronograma(
    id_contenido: string,
    id_cronograma: string,
  ): Promise<ContenidoCronograma | null> {
    return this.prisma.contenidos_cronograma
      .findFirst({
        where: { id_contenido, unidades_temporales: { id_cronograma } },
      })
      .then((contenido) => (contenido ? this.aDominio(contenido) : null));
  }

  private aDominio(contenido: {
    id_contenido_cronograma: string;
    id_contenido: string;
    id_unidad_temporal: string;
    orden_contenido: number | null;
    fecha_inicio_disponibilidad: Date | null;
    fecha_fin_disponibilidad: Date | null;
    fecha_creacion: Date;
    fecha_actualizacion: Date;
  }): ContenidoCronograma {
    return ContenidoCronogramaMapper.toDomain({
      ...contenido,
      orden_contenido: contenido.orden_contenido ?? 0,
      fecha_inicio_disponibilidad:
        contenido.fecha_inicio_disponibilidad ?? new Date(),
      fecha_fin_disponibilidad:
        contenido.fecha_fin_disponibilidad ?? new Date(),
    });
  }

  obtenerPorIdContenidoCronograma(
    id_contenido_cronograma: string,
  ): Promise<ContenidoCronograma | null> {
    return this.prisma.contenidos_cronograma
      .findUnique({
        where: { id_contenido_cronograma },
      })
      .then((contenido) => {
        if (!contenido) {
          return null;
        }
        return ContenidoCronogramaMapper.toDomain({
          ...contenido,
          orden_contenido: contenido.orden_contenido ?? 0,
          fecha_inicio_disponibilidad:
            contenido.fecha_inicio_disponibilidad ?? new Date(),
          fecha_fin_disponibilidad:
            contenido.fecha_fin_disponibilidad ?? new Date(),
        });
      });
  }

  async actualizarDisponibilidad(
    id_contenido_cronograma: string,
    fecha_inicio_disponibilidad: Date,
    fecha_fin_disponibilidad: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.asegurarAsociacionEditable(tx, id_contenido_cronograma);
      await tx.contenidos_cronograma.update({
        where: { id_contenido_cronograma },
        data: {
          fecha_inicio_disponibilidad,
          fecha_fin_disponibilidad,
          fecha_actualizacion: new Date(),
        },
      });
    });
  }

  async actualizarOrdenMasivo(asignaciones: AsignacionOrden[]): Promise<void> {
    if (asignaciones.length === 0) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      for (const asignacion of asignaciones)
        await this.asegurarAsociacionEditable(
          tx,
          asignacion.id_contenido_cronograma,
        );
      for (const asignacion of asignaciones) {
        await tx.contenidos_cronograma.update({
          where: {
            id_contenido_cronograma: asignacion.id_contenido_cronograma,
          },
          data: { orden_contenido: -asignacion.orden_contenido },
        });
      }

      for (const asignacion of asignaciones) {
        await tx.contenidos_cronograma.update({
          where: {
            id_contenido_cronograma: asignacion.id_contenido_cronograma,
          },
          data: { orden_contenido: asignacion.orden_contenido },
        });
      }
    });
  }

  async crear(
    contenidoCronograma: ContenidoCronograma,
  ): Promise<ContenidoCronograma> {
    await this.prisma.$transaction(async (tx) => {
      // Un contenido se programa a lo sumo una vez por cronograma; el
      // trigger de la base asigna el mismo id_cronograma.
      const idCronograma = await this.asegurarUnidadEditable(
        tx,
        contenidoCronograma.id_unidad_temporal,
      );
      await tx.contenidos_cronograma.create({
        data: {
          ...ContenidoCronogramaMapper.toPrisma(contenidoCronograma),
          id_cronograma: idCronograma,
        },
      });
    });
    return contenidoCronograma;
  }

  obtnerPorIdUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<ContenidoCronograma[]> {
    return this.prisma.contenidos_cronograma
      .findMany({
        where: { id_unidad_temporal },
      })
      .then((contenidos) =>
        contenidos.map((contenido) =>
          ContenidoCronogramaMapper.toDomain({
            ...contenido,
            orden_contenido: contenido.orden_contenido ?? 0,
            fecha_inicio_disponibilidad:
              contenido.fecha_inicio_disponibilidad ?? new Date(),
            fecha_fin_disponibilidad:
              contenido.fecha_fin_disponibilidad ?? new Date(),
          }),
        ),
      );
  }

  /** Bloquea el cronograma de la unidad, exige que esté editable y devuelve su id. */
  private async asegurarUnidadEditable(
    tx: Prisma.TransactionClient,
    idUnidad: string,
  ): Promise<string> {
    const estados = await tx.$queryRaw<
      { estado: string; id_cronograma: string }[]
    >(Prisma.sql`
        SELECT c.estado, c.id_cronograma::text AS id_cronograma
        FROM cronograma.cronogramas c
        JOIN cronograma.unidades_temporales u ON u.id_cronograma = c.id_cronograma
        WHERE u.id_unidad_temporal = ${idUnidad}::uuid FOR UPDATE OF c
      `);
    if (!estados.length)
      throw new ReglaOperacionCronogramaException(
        'NO_ENCONTRADO',
        'La unidad temporal no existe.',
        'UNIDAD_TEMPORAL_INEXISTENTE',
      );
    if (estados[0].estado !== 'INACTIVO')
      throw new ReglaOperacionCronogramaException(
        'CONFLICTO',
        'El cronograma está activo. Su contenido y programación son de solo lectura.',
        'PROGRAMACION_DE_SOLO_LECTURA',
      );
    return estados[0].id_cronograma;
  }

  private async asegurarAsociacionEditable(
    tx: Prisma.TransactionClient,
    idAsociacion: string,
  ): Promise<void> {
    const asociacion = await tx.contenidos_cronograma.findUnique({
      where: { id_contenido_cronograma: idAsociacion },
      select: { id_unidad_temporal: true },
    });
    if (asociacion)
      await this.asegurarUnidadEditable(tx, asociacion.id_unidad_temporal);
  }
}
