import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { UnidadVigenteDiarioPort } from '../../application/ports/unidad-vigente-diario.port';
import { CalcularUbicacionTemporalUsuarioUseCase } from '../../application/use-cases/cronograma/calcular-ubicacion-temporal-usuario.use-case';
import { CronogramaSinUnidadesTemporalesException } from '../../domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { FechaInicioUsuarioNoRegistradaException } from '../../domain/exeption/cronograma/fecha-inicio-usuario-no-registrada.exception';

interface InicioUnidad {
  inicio_nominal: Date;
  inicio_pausa: Date | null;
  fin_pausa: Date | null;
}

@Injectable()
export class PrismaUnidadVigenteDiarioAdapter implements UnidadVigenteDiarioPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calcular: CalcularUbicacionTemporalUsuarioUseCase,
  ) {}

  async nuevaUnidadVigente(idUsuario: string, hasta: Date) {
    try {
      const ubicacion = await this.calcular.execute(idUsuario, hasta);
      const idUnidad = ubicacion.id_unidad_temporal;
      if (!idUnidad || ubicacion.cronograma_finalizado) return null;

      const filas = await this.prisma.$queryRaw<InicioUnidad[]>`
        SELECT asignacion.fecha_inicio_usuario + (unidad.fecha_inicio - plantilla.inicio) * interval '1 day'
                 AS inicio_nominal,
               greatest(pausa.fecha_inicio_pausa, asignacion.fecha_inicio_usuario) AS inicio_pausa,
               pausa.fecha_fin_pausa AS fin_pausa
        FROM cronograma.cronogramas_usuario asignacion
        JOIN cronograma.unidades_temporales unidad
          ON unidad.id_cronograma = asignacion.id_cronograma AND unidad.id_unidad_temporal = ${idUnidad}::uuid
        CROSS JOIN LATERAL (
          SELECT min(fecha_inicio) AS inicio FROM cronograma.unidades_temporales
          WHERE id_cronograma = asignacion.id_cronograma
        ) plantilla
        LEFT JOIN cronograma.pausas_administrativas pausa
          ON pausa.id_cronograma_usuario = asignacion.id_cronograma_usuario AND pausa.estado_pausa <> 'ANULADA'
          AND pausa.fecha_fin_pausa > asignacion.fecha_inicio_usuario AND pausa.fecha_inicio_pausa < ${hasta}::timestamptz
        WHERE asignacion.id_cronograma_usuario = ${ubicacion.id_cronograma_usuario}::uuid
          AND asignacion.id_usuario = ${idUsuario}::uuid
          AND unidad.fecha_inicio > plantilla.inicio
        ORDER BY pausa.fecha_inicio_pausa
      `;
      if (filas.length === 0) return null;

      // Una pausa anterior al inicio de la unidad desplaza la frontera efectiva.
      let inicio = filas[0].inicio_nominal.getTime();
      for (const pausa of filas) {
        if (
          !pausa.fin_pausa ||
          !pausa.inicio_pausa ||
          pausa.inicio_pausa.getTime() >= inicio
        )
          break;
        inicio += pausa.fin_pausa.getTime() - pausa.inicio_pausa.getTime();
      }
      return inicio <= hasta.getTime()
        ? { clave: idUnidad, fecha: new Date(inicio) }
        : null;
    } catch (error) {
      if (
        error instanceof FechaInicioUsuarioNoRegistradaException ||
        error instanceof CronogramaSinUnidadesTemporalesException
      )
        return null;
      throw error;
    }
  }
}
