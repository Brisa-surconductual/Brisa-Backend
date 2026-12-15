import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  RachaRepository,
  type LecturaRacha,
  type TrazaRacha,
} from '../../application/ports/racha.repository';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';
import {
  VERSION_RACHA,
  type ResultadoRacha,
} from '../../domain/racha/racha.calculador';

@Injectable()
export class PrismaRachaRepository implements RachaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerMaximo(id: string): Promise<number> {
    const [fila] = await this.prisma.$queryRaw<{ maximo: number }[]>`
      SELECT maximo_historico_racha AS maximo FROM seguimiento.rachas
      WHERE id_usuario = ${id}::uuid`;
    return fila?.maximo ?? 0;
  }

  guardar(
    id: string,
    ahora: Date,
    r: ResultadoRacha,
    traza: TrazaRacha,
  ): Promise<{ senalesNuevas: number }> {
    const parametros = JSON.stringify(traza.parametros_usados);
    const referencia = JSON.stringify(traza.referencia_datos_fuente);
    const senales = JSON.stringify(r.senales);
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          INSERT INTO seguimiento.rachas (id_usuario, racha_activa, estado_racha, maximo_historico_racha,
            fecha_ultimo_consumo, fecha_ultima_ruptura, causa_ultima_ruptura, dias_ausencia_en_racha,
            ultimo_dia_evaluado, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
          VALUES (${id}::uuid, ${r.racha_activa}, ${r.estado_racha}::seguimiento.estado_racha_enum,
            ${r.maximo_historico_racha}, ${r.fecha_ultimo_consumo}::date, ${r.fecha_ultima_ruptura}::date,
            ${r.causa_ultima_ruptura}::seguimiento.causa_ruptura_racha_enum, ${r.dias_ausencia_en_racha},
            ${r.ultimo_dia_evaluado}::date, ${VERSION_RACHA}, ${parametros}::jsonb, ${referencia}::jsonb, ${ahora})
          ON CONFLICT (id_usuario) DO UPDATE SET
            racha_activa = EXCLUDED.racha_activa, estado_racha = EXCLUDED.estado_racha,
            maximo_historico_racha = GREATEST(seguimiento.rachas.maximo_historico_racha, EXCLUDED.maximo_historico_racha),
            fecha_ultimo_consumo = EXCLUDED.fecha_ultimo_consumo, fecha_ultima_ruptura = EXCLUDED.fecha_ultima_ruptura,
            causa_ultima_ruptura = EXCLUDED.causa_ultima_ruptura, dias_ausencia_en_racha = EXCLUDED.dias_ausencia_en_racha,
            ultimo_dia_evaluado = EXCLUDED.ultimo_dia_evaluado, version_regla = EXCLUDED.version_regla,
            parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
            timestamp_calculo = EXCLUDED.timestamp_calculo, fecha_actualizacion = now()`;
        // Una señal ya emitida nunca se reemplaza ni se retira (RF-59). Dos series
        // distintas siempre tienen un día con actividad entre ellas, así que una
        // señal pegada a otra (±1 día) solo nace al reclasificar un dato tardío
        // sobre la misma pausa: no se registra una segunda.
        const senalesNuevas = await tx.$executeRaw`
          INSERT INTO seguimiento.senales_racha (id_usuario, fecha_dia_ausencia, racha_en_pausa, fecha_creacion)
          SELECT ${id}::uuid, x.fecha_dia_ausencia, x.racha_en_pausa, ${ahora}
          FROM jsonb_to_recordset(${senales}::jsonb) x(fecha_dia_ausencia date, racha_en_pausa integer)
          WHERE NOT EXISTS (
            SELECT 1 FROM seguimiento.senales_racha previa
            WHERE previa.id_usuario = ${id}::uuid
              AND previa.fecha_dia_ausencia BETWEEN x.fecha_dia_ausencia - 1 AND x.fecha_dia_ausencia + 1)
          ON CONFLICT (id_usuario, fecha_dia_ausencia) DO NOTHING`;
        return { senalesNuevas };
      },
      { timeout: configuracionRecalculo().timeoutMs },
    );
  }

  async leer(id: string): Promise<LecturaRacha> {
    const [fila] = await this.prisma.$queryRaw<
      (Omit<LecturaRacha, 'estado_indicador'> & {
        estado_indicador: LecturaRacha['estado_indicador'] | null;
      })[]
    >`
      SELECT r.racha_activa, r.estado_racha::text AS estado_racha, r.maximo_historico_racha,
        r.fecha_ultimo_consumo::text AS fecha_ultimo_consumo, r.fecha_ultima_ruptura::text AS fecha_ultima_ruptura,
        r.causa_ultima_ruptura::text AS causa_ultima_ruptura,
        e.estado::text AS estado_indicador, e.fecha_ultimo_calculo_exitoso AS fecha_ultimo_calculo
      FROM seguimiento.rachas r
      LEFT JOIN seguimiento.estado_indicadores e
        ON e.id_usuario = r.id_usuario AND e.indicador = 'RACHA'
      WHERE r.id_usuario = ${id}::uuid`;
    if (!fila)
      return {
        racha_activa: 0,
        estado_racha: 'SIN_RACHA',
        maximo_historico_racha: 0,
        fecha_ultimo_consumo: null,
        fecha_ultima_ruptura: null,
        causa_ultima_ruptura: null,
        estado_indicador: 'DESACTUALIZADO',
        fecha_ultimo_calculo: null,
      };
    return {
      ...fila,
      estado_indicador: fila.estado_indicador ?? 'DESACTUALIZADO',
    };
  }
}
