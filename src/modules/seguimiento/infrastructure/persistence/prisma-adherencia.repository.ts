import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  AdherenciaRepository,
  type CalculoAdherencia,
  type ResultadoAdherenciaGlobal,
  type SesionConsolidadaAdherencia,
} from '../../application/ports/adherencia.repository';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';
import { guardarAdherencia } from './guardar-adherencia';

@Injectable()
export class PrismaAdherenciaRepository implements AdherenciaRepository {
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

  obtenerSesiones(
    id: string,
    ahora: Date,
  ): Promise<SesionConsolidadaAdherencia[]> {
    return this.prisma.$queryRaw<SesionConsolidadaAdherencia[]>`
      SELECT id_sesion, id_unidad_temporal
      FROM seguimiento.sesiones_chat
      WHERE id_usuario = ${id}::uuid AND tipo_sesion = 'REGULAR'
        AND estado_cierre = 'COMPLETADA' AND fecha_fin <= ${ahora}`;
  }

  guardar(
    id: string,
    ahora: Date,
    calculo: CalculoAdherencia,
  ): Promise<string[]> {
    return this.prisma.$transaction(
      (tx) => guardarAdherencia(tx, id, ahora, calculo),
      { timeout: configuracionRecalculo().timeoutMs },
    );
  }
}
