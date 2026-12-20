import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { Indicador } from '../../application/ports/calculador-indicadores';
import {
  ColaRecalculoRepository,
  type EjecucionRecalculo,
  type EstadoEjecucion,
  type EstadoIndicador,
  type FuenteEvento,
  type TrabajoRecalculo,
} from '../../application/ports/cola-recalculo.repository';

@Injectable()
export class PrismaColaRecalculoRepository implements ColaRecalculoRepository {
  private readonly logger = new Logger(PrismaColaRecalculoRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async reclamar(): Promise<TrabajoRecalculo | null> {
    const [trabajo] = await this.prisma.$queryRaw<TrabajoRecalculo[]>`
      SELECT r.r_id_trabajo AS "idTrabajo", r.r_id_usuario AS "idUsuario",
        r.r_fuentes::text[] AS fuentes, r.r_ids_registro_origen::text[] AS "idsRegistroOrigen",
        r.r_intentos AS intentos, c.fecha_creacion AS "fechaCreacion"
      FROM seguimiento.fn_reclamar_recalculos(1) r
      JOIN seguimiento.cola_recalculo c ON c.id_trabajo = r.r_id_trabajo`;
    return trabajo ?? null;
  }

  async indicadoresPara(fuentes: FuenteEvento[]): Promise<Indicador[]> {
    const filas = await this.prisma.$queryRaw<{ indicador: Indicador }[]>`
      SELECT d.r_indicador::text AS indicador
      FROM unnest(${fuentes}::text[]) f(fuente)
      CROSS JOIN LATERAL seguimiento.fn_indicadores_por_evento(f.fuente::seguimiento.fuente_evento_enum) d
      GROUP BY d.r_indicador
      ORDER BY min(d.r_orden_ejecucion), d.r_indicador`;
    return filas.map(({ indicador }) => indicador);
  }

  async marcar(
    idUsuario: string,
    indicadores: Indicador[],
    estado: EstadoIndicador,
    error?: string,
  ): Promise<void> {
    if (indicadores.length === 0) return;
    await this.prisma.$executeRaw`
      SELECT seguimiento.fn_marcar_indicadores(${idUsuario}::uuid,
        ${indicadores}::text[]::seguimiento.indicador_enum[],
        ${estado}::seguimiento.estado_indicador_enum, ${error ?? null}::text)`;
  }

  async finalizar(
    idTrabajo: string,
    estado: EstadoEjecucion,
    error: string | null,
    reintentarEnMs: number | null,
  ): Promise<void> {
    const segundos = reintentarEnMs === null ? null : reintentarEnMs / 1000;
    await this.prisma.$queryRaw`
      SELECT r_id_trabajo_vigente FROM seguimiento.fn_finalizar_recalculo(
        ${idTrabajo}::uuid, ${estado}::seguimiento.estado_recalculo_enum, ${error}::text,
        make_interval(secs => ${segundos}::float8))`;
  }

  async registrar(e: EjecucionRecalculo): Promise<void> {
    await this.prisma.$executeRaw`
      SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${e.idUsuario}::uuid,
        ${e.fuente}::seguimiento.fuente_evento_enum, ${e.idEventoOrigen}::uuid,
        ${JSON.stringify(e.indicadores)}::jsonb, ${e.estado}::seguimiento.estado_recalculo_enum,
        ${e.duracionMs}::int, ${e.error}::text, ${e.revisionTecnica})`;
  }

  async recuperarColgados(
    antiguedadMs: number,
    maxIntentos: number,
  ): Promise<number> {
    const colgados = await this.prisma.$queryRaw<
      {
        idTrabajo: string;
        idUsuario: string;
        fuente: FuenteEvento;
        intentos: number;
      }[]
    >`
      SELECT id_trabajo AS "idTrabajo", id_usuario AS "idUsuario",
        fuentes[1]::text AS fuente, intentos FROM seguimiento.cola_recalculo
      WHERE estado = 'EN_PROCESO'
        AND reclamado_en < now() - make_interval(secs => ${antiguedadMs / 1000}::float8)`;
    let recuperados = 0;
    for (const { idTrabajo, idUsuario, fuente, intentos } of colgados) {
      const agotado = intentos > maxIntentos;
      try {
        await this.finalizar(
          idTrabajo,
          'FALLIDO',
          'TRABAJO_COLGADO',
          agotado ? null : 0,
        );
        recuperados++;
        if (agotado) {
          await this.marcarAbandonados(idUsuario, 'TRABAJO_COLGADO');
          await this.registrar({
            idUsuario,
            fuente,
            idEventoOrigen: null,
            indicadores: [],
            estado: 'FALLIDO',
            duracionMs: 0,
            error: 'TRABAJO_COLGADO',
            revisionTecnica: true,
          });
        }
      } catch {
        // Normalmente, porque terminó entre la lectura y el cierre.
        this.logger.warn(`No se pudo recuperar el trabajo ${idTrabajo}.`);
      }
    }
    return recuperados;
  }

  async marcarAbandonados(idUsuario: string, error: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE seguimiento.estado_indicadores
      SET estado = 'ERROR_CALCULO', ultimo_error = ${error}, fecha_ultimo_intento = now()
      WHERE id_usuario = ${idUsuario}::uuid AND estado = 'CALCULANDO'`;
  }

  async agendarCierre(idUsuario: string, fecha: Date | null): Promise<void> {
    // Una cita ya vencida la consume `encolarCierresVencidos`: un recálculo por
    // evento que llegue antes no puede correrla y dejar la unidad sin cerrar.
    if (fecha === null) {
      await this.prisma.$executeRaw`
        DELETE FROM seguimiento.agenda_cierres
        WHERE id_usuario = ${idUsuario}::uuid AND proximo_cierre > now()`;
      return;
    }
    try {
      await this.prisma.$executeRaw`
        INSERT INTO seguimiento.agenda_cierres (id_usuario, proximo_cierre)
        VALUES (${idUsuario}::uuid, ${fecha})
        ON CONFLICT (id_usuario) DO UPDATE SET proximo_cierre = EXCLUDED.proximo_cierre
        WHERE agenda_cierres.proximo_cierre > now()`;
    } catch (cause) {
      // 23503: el usuario se suprimió mientras se calculaba; no hay qué agendar.
      if (!(cause instanceof Error) || !cause.message.includes('23503'))
        throw cause;
    }
  }

  async encolarCierresVencidos(): Promise<number> {
    const vencidos = await this.prisma.$queryRaw<unknown[]>`
      WITH vencidos AS (
        -- Se aplaza en vez de borrar: el cálculo que termine bien la reescribe.
        UPDATE seguimiento.agenda_cierres SET proximo_cierre = now() + interval '1 hour'
        WHERE proximo_cierre <= now() RETURNING id_usuario
      )
      SELECT
        (SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(
          v.id_usuario, 'CIERRE_UNIDAD', NULL, interval '0')) AS cierre,
        (SELECT r_id_trabajo FROM seguimiento.fn_encolar_recalculo(
          v.id_usuario, 'RECALCULO_PROGRAMADO', NULL, interval '0')) AS programado
      FROM vencidos v`;
    return vencidos.length;
  }

  async purgarFinalizados(): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM seguimiento.cola_recalculo
      WHERE estado = 'COMPLETADO' AND fecha_creacion < now() - interval '7 days'`;
  }
}
