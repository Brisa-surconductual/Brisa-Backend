import {Injectable} from "@nestjs/common";
import {UnidadTemporalRepository} from "../../domain/repositories/unidad-temporal.repository";
import {UnidadTemporal} from "../../domain/entities/unidad-temporal.entity";
import { PrismaService } from "prisma/prisma.service";
import {UnidadesTemporalesMapper, type FilaUnidadTemporal} from "../mappers/unidades-temporales.mapper";
import { AsignacionOrdenUnidad } from "../../application/service/reordenar-unidad-temporal.service";
import type { Prisma } from '@prisma/client';
import { UnidadTemporalNoEncontradaException } from '../../domain/exeption/unidades-temporales/unidad-temporal-no-encotrada.exception';
import { unidadTemporalUsadaPorUsuariosException } from '../../domain/exeption/unidades-temporales/unidad-temporal-usada-por-usuarios.expetion';
import { exigirUnidadEditable } from '../../domain/policies/edicion-unidad-temporal.policy';

@Injectable()
export class PrismaUnidadTemporalRepository implements UnidadTemporalRepository {
  constructor(private readonly prisma: PrismaService) {}

  async crearConReordenamiento(
    unidadTemporal: UnidadTemporal,
    reordenamientoHermanas: AsignacionOrdenUnidad[],
  ): Promise<UnidadTemporal> {
    await this.prisma.$transaction(async (tx) => {
      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: -asignacion.orden_unidad },
        });
      }

      await this.insertarUnidad(tx, unidadTemporal);

      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: asignacion.orden_unidad },
        });
      }
    });

    return unidadTemporal;
  }

  async obtenerUnidadesTemporalesPorIdCronograma(
    id_cronograma: string,
  ): Promise<UnidadTemporal[]> {
    return this.obtenerPorCronograma(id_cronograma);
  }

  async eliminarConReordenamiento(
    idUnidadTemporal: string,
    reordenamientoHermanas: AsignacionOrdenUnidad[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Fase 1: mover hermanas a órdenes negativos (espacio libre de colisiones)
      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: -asignacion.orden_unidad },
        });
      }

      await tx.unidades_temporales.delete({
        where: { id_unidad_temporal: idUnidadTemporal },
      });

      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: asignacion.orden_unidad },
        });
      }
    });
  }

  async actualizarUnidadTemporal(
    unidadTemporal: UnidadTemporal,
  ): Promise<UnidadTemporal> {
    await this.prisma.unidades_temporales.update({
      where: { id_unidad_temporal: unidadTemporal.id_unidad_Temporal },
      data: {
        nombre_unidad: String(unidadTemporal.nombre),
        orden_unidad: unidadTemporal.orden_unidad,
        fecha_inicio: unidadTemporal.fecha_inicio,
        fecha_fin: unidadTemporal.fecha_fin,
        fecha_actualizacion: unidadTemporal.fecha_actualizacion,
      },
    });

    return unidadTemporal;
  }

  async obtenerPorIdUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<UnidadTemporal | null> {
    const [unidad] = await this.prisma.$queryRaw<FilaUnidadTemporal[]>`
      SELECT * FROM cronograma.unidades_temporales
      WHERE id_unidad_temporal = ${id_unidad_temporal}::uuid`;
    return unidad ? UnidadesTemporalesMapper.toDomain(unidad) : null;
  }

  obtnerIdCronogramaPorIdUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<string> {
    return this.prisma.unidades_temporales
      .findUnique({
        where: { id_unidad_temporal },
        select: { id_cronograma: true },
      })
      .then((result) => {
        if (!result) {
          throw new Error(
            `Unidad temporal con id ${id_unidad_temporal} no encontrada`,
          );
        }
        return result.id_cronograma;
      });
  }

  async crearUnidadTemporal(
    unidadTemporal: UnidadTemporal,
  ): Promise<UnidadTemporal> {
    await this.prisma.$transaction(async (tx) => {
      await this.insertarUnidad(tx, unidadTemporal);
    });

    return unidadTemporal;
  }

  async obtenerPorCronograma(id_cronograma: string): Promise<UnidadTemporal[]> {
    const unidades = await this.prisma.$queryRaw<FilaUnidadTemporal[]>`
      SELECT * FROM cronograma.unidades_temporales
      WHERE id_cronograma = ${id_cronograma}::uuid ORDER BY orden_unidad`;
    return unidades.map((unidad) => UnidadesTemporalesMapper.toDomain(unidad));
  }

  async actualizarConReordenamiento(
    unidadActualizada: UnidadTemporal,
    reordenamientoHermanas: AsignacionOrdenUnidad[],
    tieneHistoria?: boolean,
  ): Promise<UnidadTemporal> {
    await this.prisma.$transaction(async (tx) => {
      const anterior = tieneHistoria === undefined
        ? null
        : await this.bloquearUnidadEditable(tx, unidadActualizada.id_unidad_Temporal);
      // Fase 1: mover TODAS (hermanas + la editada) a órdenes negativos
      await tx.unidades_temporales.update({
        where: { id_unidad_temporal: unidadActualizada.id_unidad_Temporal },
        data: { orden_unidad: -unidadActualizada.orden_unidad },
      });

      if (anterior && tieneHistoria !== undefined && anterior.tiene_historia !== tieneHistoria) {
        await tx.$executeRaw`
          UPDATE cronograma.unidades_temporales SET tiene_historia = ${tieneHistoria}
          WHERE id_unidad_temporal = ${unidadActualizada.id_unidad_Temporal}::uuid`;
      }

      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: -asignacion.orden_unidad },
        });
      }

      // Fase 2: asignar valores finales positivos, incluyendo nombre/fechas de la editada
      await tx.unidades_temporales.update({
        where: { id_unidad_temporal: unidadActualizada.id_unidad_Temporal },
        data: {
          nombre_unidad: String(unidadActualizada.nombre),
          orden_unidad: unidadActualizada.orden_unidad,
          fecha_inicio: unidadActualizada.fecha_inicio,
          fecha_fin: unidadActualizada.fecha_fin,
          fecha_actualizacion: unidadActualizada.fecha_actualizacion,
        },
      });

      for (const asignacion of reordenamientoHermanas) {
        await tx.unidades_temporales.update({
          where: { id_unidad_temporal: asignacion.id_unidad_temporal },
          data: { orden_unidad: asignacion.orden_unidad },
        });
      }
    });

    return unidadActualizada;
  }

  async actualizarHistoria(idUnidad: string, tieneHistoria: boolean): Promise<UnidadTemporal> {
    return this.prisma.$transaction(async (tx) => {
      const unidad = await this.bloquearUnidadEditable(tx, idUnidad);
      if (unidad.tiene_historia === tieneHistoria) return unidad;
      const [actualizada] = await tx.$queryRaw<FilaUnidadTemporal[]>`
        UPDATE cronograma.unidades_temporales
        SET tiene_historia = ${tieneHistoria}, fecha_actualizacion = clock_timestamp()
        WHERE id_unidad_temporal = ${idUnidad}::uuid
        RETURNING *`;
      return UnidadesTemporalesMapper.toDomain(actualizada);
    });
  }

  private async bloquearUnidadEditable(tx: Prisma.TransactionClient, idUnidad: string): Promise<UnidadTemporal> {
    // El bloqueo serializa el cambio con cualquier otra edición o marca de uso.
    const [fila] = await tx.$queryRaw<FilaUnidadTemporal[]>`
      SELECT * FROM cronograma.unidades_temporales
      WHERE id_unidad_temporal = ${idUnidad}::uuid FOR UPDATE`;
    if (!fila) throw new UnidadTemporalNoEncontradaException();
    const unidad = UnidadesTemporalesMapper.toDomain(fila);
    const [reloj] = await tx.$queryRaw<{ ahora: Date }[]>`SELECT clock_timestamp() AS ahora`;
    exigirUnidadEditable(unidad, reloj.ahora);

    // Además de la marca histórica, un participante puede haber alcanzado la
    // unidad en su cronograma individual aunque las fechas de plantilla sean futuras.
    const [uso] = await tx.$queryRaw<{ utilizada: boolean }[]>`
      WITH candidatos AS MATERIALIZED (
        SELECT id_usuario FROM cronograma.cronogramas_usuario
        WHERE id_cronograma = ${unidad.id_cronograma}::uuid
          AND fecha_inicio_usuario <= ${reloj.ahora}::timestamptz
      )
      SELECT EXISTS (
        SELECT 1 FROM candidatos c
        CROSS JOIN LATERAL cronograma.fn_ubicacion_temporal_usuario(c.id_usuario, ${reloj.ahora}::timestamptz) ubicacion
        WHERE ubicacion.id_cronograma = ${unidad.id_cronograma}::uuid
          AND ubicacion.tiempo_efectivo_transcurrido_segundos >= (
            SELECT (${unidad.fecha_inicio}::date - MIN(fecha_inicio)) * 86400
            FROM cronograma.unidades_temporales
            WHERE id_cronograma = ${unidad.id_cronograma}::uuid
          )
      ) AS utilizada`;
    if (uso.utilizada) throw new unidadTemporalUsadaPorUsuariosException();
    return unidad;
  }

  private async insertarUnidad(tx: Prisma.TransactionClient, unidad: UnidadTemporal): Promise<void> {
    const fila = UnidadesTemporalesMapper.toPrisma(unidad);
    await tx.$executeRaw`
      INSERT INTO cronograma.unidades_temporales
        (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin,
         utilizada_por_usuarios, fecha_creacion, fecha_actualizacion, tiene_historia)
      VALUES (${fila.id_unidad_temporal}::uuid, ${fila.id_cronograma}::uuid, ${fila.nombre_unidad},
              ${fila.orden_unidad}, ${fila.fecha_inicio}::date, ${fila.fecha_fin}::date,
              ${fila.utilizada_por_usuarios}, ${fila.fecha_creacion}, ${fila.fecha_actualizacion}, ${fila.tiene_historia})`;
  }
}
