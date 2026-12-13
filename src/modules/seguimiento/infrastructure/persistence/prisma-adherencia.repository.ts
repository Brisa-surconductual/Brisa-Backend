import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  AdherenciaRepository,
  type CalcularAdherencia,
  type ResultadoAdherenciaGlobal,
  type SesionConsolidadaAdherencia,
} from '../../application/ports/adherencia.repository';
import {
  guardarAdherencia,
  marcarAdherencia,
  type FuenteAdherencia,
} from './guardar-adherencia';

interface TrabajoAdherencia {
  id_usuario: string;
  fuente: FuenteAdherencia;
  revision: bigint;
  intentos: number;
}

function reintentarEn(ahora: Date, intentos: number): Date {
  return new Date(ahora.getTime() + 1000 * Math.min(300, 2 ** (intentos + 1)));
}

@Injectable()
export class PrismaAdherenciaRepository implements AdherenciaRepository {
  private readonly logger = new Logger(PrismaAdherenciaRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async obtenerGlobal(
    idUsuario: string,
    idUnidad: string,
  ): Promise<ResultadoAdherenciaGlobal | null> {
    // Cada componente conserva "valor": null cuando tiene una causa funcional.
    const [fila] = await this.prisma.$queryRaw<
      (Omit<
        ResultadoAdherenciaGlobal,
        'codigo_indicador' | 'causa' | 'timestamp_calculo'
      > & {
        causa: ResultadoAdherenciaGlobal['causa'] | null;
        timestamp_calculo: Date;
      })[]
    >`
      SELECT id_usuario, id_unidad_temporal, indice::float8 AS indice_adherencia_global,
        causa_indice::text AS causa, pesos_efectivos, observacion AS observacion_calculo,
        tipo_valor::text, version_regla, timestamp_calculo,
        jsonb_build_object(
          'chat', jsonb_build_object('valor', componente_chat) ||
            jsonb_strip_nulls(jsonb_build_object('causa', causa_chat)),
          'diario', jsonb_build_object('valor', componente_diario) ||
            jsonb_strip_nulls(jsonb_build_object('causa', causa_diario)),
          'gamificacion', jsonb_build_object('valor', componente_gamificacion) ||
            jsonb_strip_nulls(jsonb_build_object('causa', causa_gamificacion)),
          'notificaciones', jsonb_build_object('valor', componente_notificaciones) ||
            jsonb_strip_nulls(jsonb_build_object('causa', causa_notificaciones))
        ) AS componentes
      FROM seguimiento.adherencia_global
      WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid`;
    if (!fila) return null;
    const { causa, timestamp_calculo, ...resultado } = fila;
    return {
      codigo_indicador: 'RF-67',
      ...resultado,
      ...(causa ? { causa } : {}),
      timestamp_calculo: timestamp_calculo.toISOString(),
    };
  }

  async procesarSiguiente(calcular: CalcularAdherencia): Promise<boolean> {
    let trabajo: TrabajoAdherencia | undefined;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          [trabajo] = await tx.$queryRaw<TrabajoAdherencia[]>`
          SELECT id_usuario, fuente::text, revision, intentos
          FROM seguimiento.recalculos_adherencia WHERE disponible_desde <= now()
          ORDER BY disponible_desde, id_usuario LIMIT 1 FOR UPDATE SKIP LOCKED`;
          if (!trabajo) return false;
          const id = trabajo.id_usuario;
          const ahora = new Date();
          const sesiones = await tx.$queryRaw<SesionConsolidadaAdherencia[]>`
          SELECT id_sesion, id_unidad_temporal
          FROM seguimiento.sesiones_chat
          WHERE id_usuario = ${id}::uuid AND tipo_sesion = 'REGULAR'
            AND estado_cierre = 'COMPLETADA' AND fecha_fin <= ${ahora}`;
          const calculo = await calcular(id, sesiones, ahora);
          await guardarAdherencia(tx, id, ahora, trabajo.fuente, calculo);

          const siguiente = calculo.reintentar
            ? reintentarEn(ahora, trabajo.intentos)
            : calculo.proximoCierre;
          if (siguiente) {
            const fuente = calculo.reintentar
              ? trabajo.fuente
              : 'CIERRE_UNIDAD';
            const intentos = calculo.reintentar
              ? Math.min(trabajo.intentos + 1, 9)
              : 0;
            await tx.$executeRaw`
            UPDATE seguimiento.recalculos_adherencia SET disponible_desde = ${siguiente},
              fuente = ${fuente}::seguimiento.fuente_evento_enum, intentos = ${intentos}
            WHERE id_usuario = ${id}::uuid`;
          } else {
            await tx.$executeRaw`DELETE FROM seguimiento.recalculos_adherencia WHERE id_usuario = ${id}::uuid`;
          }
          return true;
        },
        { timeout: 30_000 },
      );
    } catch (cause) {
      if (!trabajo) throw cause;
      await this.aplazar(trabajo);
      this.logger.warn(
        'No se pudo calcular la adherencia. Se programó un reintento.',
      );
      return true;
    }
  }

  private async aplazar(trabajo: TrabajoAdherencia): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const id = trabajo.id_usuario;
      const siguiente = reintentarEn(new Date(), trabajo.intentos);
      const actualizado = await tx.$executeRaw`
        UPDATE seguimiento.recalculos_adherencia SET disponible_desde = ${siguiente},
          intentos = LEAST(intentos + 1, 9) WHERE id_usuario = ${id}::uuid AND revision = ${trabajo.revision}`;
      if (actualizado === 0) return;
      const motivo = 'No se pudo calcular la adherencia.';
      for (const indicador of [
        'ADHERENCIA_SESIONES',
        'USO_DIARIO',
        'ADHERENCIA_GLOBAL',
      ] as const)
        await marcarAdherencia(tx, id, indicador, 'ERROR_CALCULO', motivo);
      await tx.$executeRaw`
        SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${id}::uuid,
          ${trabajo.fuente}::seguimiento.fuente_evento_enum, NULL,
          '[{"indicador":"ADHERENCIA_GLOBAL"}]'::jsonb, 'FALLIDO', 0, ${motivo}::text, true)`;
    });
  }
}
