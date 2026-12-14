import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  IndicadoresClinicosRepository,
  type CalculoIndicadoresClinicos,
  type DatosClinicos,
} from '../../application/ports/indicadores-clinicos.repository';
import {
  guardarIndicadoresClinicos,
  registrarCalculoClinico,
} from './guardar-indicadores-clinicos';

interface TrabajoClinico {
  id_usuario: string;
  fuente: string;
  revision: bigint;
}

@Injectable()
export class PrismaIndicadoresClinicosRepository implements IndicadoresClinicosRepository {
  private readonly logger = new Logger(
    PrismaIndicadoresClinicosRepository.name,
  );

  constructor(private readonly prisma: PrismaService) {}

  async procesarSiguiente(
    calcular: (
      idUsuario: string,
      datos: DatosClinicos,
      ahora: Date,
    ) => Promise<CalculoIndicadoresClinicos>,
  ): Promise<boolean> {
    let trabajo: TrabajoClinico | undefined;
    const inicio = Date.now();
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          [trabajo] = await tx.$queryRaw<TrabajoClinico[]>`
          SELECT id_usuario, fuente::text, revision FROM seguimiento.recalculos_clinicos
          WHERE disponible_desde <= now()
          ORDER BY disponible_desde, id_usuario LIMIT 1 FOR UPDATE SKIP LOCKED`;
          if (!trabajo) return false;
          const { id_usuario: id, fuente } = trabajo;
          const ahora = new Date();
          const datos = await this.leerDatos(tx, id);
          const resultado = await calcular(id, datos, ahora);
          await guardarIndicadoresClinicos(tx, id, ahora, resultado);
          await registrarCalculoClinico(
            tx,
            id,
            fuente,
            ahora,
            Date.now() - inicio,
          );
          await tx.$executeRaw`DELETE FROM seguimiento.recalculos_clinicos WHERE id_usuario = ${id}::uuid`;
          return true;
        },
        {
          timeout: 15_000,
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        },
      );
    } catch (cause) {
      if (!trabajo) throw cause;
      this.logger.warn(
        'No fue posible calcular los indicadores clínicos. Se programó un reintento.',
      );
      await this.aplazar(trabajo, Date.now() - inicio);
      return true;
    }
  }

  private async leerDatos(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<DatosClinicos> {
    const diario = await tx.$queryRaw<DatosClinicos['diario']>`
      SELECT e.fecha_local::text AS fecha, e.codigo_estado AS codigo,
        e.version_catalogo_estado AS version_catalogo,
        e.nivel_deseo_consumo::int AS nivel, e.deseo_no_seguro, e.en_pausa
      FROM seguimiento.entradas_diario e WHERE e.id_usuario = ${id}::uuid`;
    const craving = await tx.$queryRaw<DatosClinicos['craving']>`
      SELECT fecha_local::text AS fecha, franja_horaria::text AS franja,
        dia_semana::text, nivel::float8, fuente::text, en_pausa
      FROM seguimiento.v_registros_craving
      WHERE id_usuario = ${id}::uuid AND fuente IN ('DIARIO', 'CHAT') AND nivel IS NOT NULL`;
    return { diario, craving };
  }

  private async aplazar(
    trabajo: TrabajoClinico,
    duracion: number,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const actualizado = await tx.$executeRaw`
        UPDATE seguimiento.recalculos_clinicos
        SET disponible_desde = now() + make_interval(secs => LEAST(60, power(2, LEAST(intentos + 1, 6)))),
            intentos = LEAST(intentos + 1, 6)
        WHERE id_usuario = ${trabajo.id_usuario}::uuid AND revision = ${trabajo.revision}
          AND disponible_desde <= now()`;
      if (actualizado === 0) return;
      await registrarCalculoClinico(
        tx,
        trabajo.id_usuario,
        trabajo.fuente,
        new Date(),
        duracion,
        'No se pudo guardar el recálculo de indicadores clínicos.',
      );
    });
  }
}
