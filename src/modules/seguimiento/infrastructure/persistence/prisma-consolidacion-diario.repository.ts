import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { EntradaSeguimientoDiario } from '../../../diario/domain/results/datos-diario-seguimiento';
import {
  ConsolidacionDiarioPort,
  type ConsolidacionDiarioTransaccion,
  type FalloConsolidacionDiario,
} from '../../application/ports/consolidacion-diario.port';
import type {
  PendienteDiario,
  ResultadoConsolidacionDiario,
} from '../../domain/consolidacion-diario';
import { PrismaEfectosSeguimiento } from './prisma-efectos-seguimiento';

@Injectable()
export class PrismaConsolidacionDiarioRepository extends ConsolidacionDiarioPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  ejecutar<T>(
    operacion: (tx: ConsolidacionDiarioTransaccion) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => {
      const efectos = new PrismaEfectosSeguimiento(tx);
      return operacion({
        tomarPendiente: (id) => this.tomarPendiente(tx, id),
        guardar: (idUsuario, entrada) => this.guardar(tx, idUsuario, entrada),
        deteccion: efectos,
        recalculo: efectos,
        registrarBitacora: (resultado) => this.bitacora(tx, resultado),
        quitarPendiente: async (id) => {
          await tx.$executeRaw`
            DELETE FROM seguimiento.consolidaciones_diario_pendientes
            WHERE id_entrada = ${id}::uuid`;
        },
      });
    });
  }

  listarPendientes(ahora: Date, limite: number): Promise<PendienteDiario[]> {
    return this.prisma.$queryRaw<PendienteDiario[]>`
      SELECT id_entrada, id_usuario, intentos
      FROM seguimiento.consolidaciones_diario_pendientes
      WHERE proximo_intento <= ${ahora}
      ORDER BY proximo_intento, id_entrada LIMIT ${limite}`;
  }

  async registrarFallo(fallo: FalloConsolidacionDiario): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE seguimiento.consolidaciones_diario_pendientes
        SET intentos = intentos + 1, ultimo_error = ${fallo.error},
            proximo_intento = ${fallo.proximoIntento}
        WHERE id_entrada = ${fallo.idEntrada}::uuid`;
      if (fallo.bitacora) await this.bitacora(tx, fallo.bitacora);
    });
  }

  private async tomarPendiente(
    tx: Prisma.TransactionClient,
    idEntrada: string,
  ): Promise<boolean> {
    const filas = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM seguimiento.consolidaciones_diario_pendientes
      WHERE id_entrada = ${idEntrada}::uuid FOR UPDATE`;
    return filas.length > 0;
  }

  private async guardar(
    tx: Prisma.TransactionClient,
    idUsuario: string,
    entrada: EntradaSeguimientoDiario,
  ): Promise<'EXITOSA' | 'OMITIDA'> {
    const [fila] = await tx.$queryRaw<{ resultado: 'EXITOSA' | 'OMITIDA' }[]>`
      SELECT r_resultado::text AS resultado
      FROM seguimiento.fn_consolidar_entrada_diario(
        ${entrada.id_entrada}::uuid, ${idUsuario}::uuid, ${entrada.estado_emocional}::varchar,
        ${entrada.version_catalogo_estado}::integer, ${entrada.nivel_deseo_consumo}::smallint,
        ${entrada.deseo_no_seguro}::boolean, ${entrada.fecha_hora_registro}::timestamptz
      )`;
    if (!fila) throw new Error('La base no confirmó la consolidación.');
    return fila.resultado;
  }

  // Sin id de entrada: la bitácora es inmutable y no debe poder relacionar
  // a la persona con una entrada que después se anonimice.
  private async bitacora(
    tx: Prisma.TransactionClient,
    { id_usuario, resultado, motivo, timestamp }: ResultadoConsolidacionDiario,
  ): Promise<void> {
    const fallo = resultado === 'FALLIDA';
    await tx.$executeRaw`
      INSERT INTO seguimiento.bitacora_recalculo (
        tipo_proceso, id_usuario, fuente, estado, detalle_error, revision_tecnica,
        detalle_consolidacion, fecha_registro
      ) VALUES (
        'CONSOLIDACION_DIARIO', ${id_usuario}::uuid, 'NUEVA_ENTRADA_DIARIO',
        ${fallo ? 'FALLIDO' : 'EXITOSO'}::seguimiento.estado_recalculo_enum,
        ${fallo ? 'Se agotaron los reintentos de consolidación.' : null}, ${fallo},
        ${JSON.stringify({ resultado, motivo })}::jsonb, ${timestamp}::timestamptz
      )`;
  }
}
