import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  IndicadoresClinicosRepository,
  type CalculoIndicadoresClinicos,
  type DatosClinicos,
} from '../../application/ports/indicadores-clinicos.repository';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';
import type { AgrupacionEmocional } from '../../domain/craving-emocion/indicadores-clinicos';
import {
  guardarAsociacion,
  guardarCravingPorUnidad,
  guardarDistribuciones,
  guardarPatrones,
} from './guardar-indicadores-clinicos';

@Injectable()
export class PrismaIndicadoresClinicosRepository implements IndicadoresClinicosRepository {
  constructor(private readonly prisma: PrismaService) {}

  leerDatos(id: string): Promise<DatosClinicos> {
    return this.prisma.$transaction(
      async (tx) => {
        const diario = await tx.$queryRaw<DatosClinicos['diario']>`
          SELECT e.fecha_local::text AS fecha, e.codigo_estado AS codigo,
            e.version_catalogo_estado AS version_catalogo,
            e.nivel_deseo_consumo::int AS nivel, e.deseo_no_seguro, e.en_pausa,
            e.fecha_hora_registro AS instante
          FROM seguimiento.entradas_diario e WHERE e.id_usuario = ${id}::uuid`;
        const craving = await tx.$queryRaw<DatosClinicos['craving']>`
          SELECT fecha_local::text AS fecha, franja_horaria::text AS franja,
            dia_semana::text, nivel::float8, fuente::text, en_pausa,
            timestamp_registro AS instante
          FROM seguimiento.v_registros_craving
          WHERE id_usuario = ${id}::uuid AND fuente IN ('DIARIO', 'CHAT') AND nivel IS NOT NULL`;
        return { diario, craving };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  guardarPatrones(
    id: string,
    ahora: Date,
    patrones: CalculoIndicadoresClinicos['patrones'],
    minimo: number,
  ): Promise<void> {
    return this.enTransaccion((tx) =>
      guardarPatrones(tx, id, ahora, patrones, minimo),
    );
  }

  guardarDistribuciones(
    id: string,
    ahora: Date,
    agrupacion: AgrupacionEmocional,
    distribuciones: CalculoIndicadoresClinicos['distribuciones'],
  ): Promise<void> {
    return this.enTransaccion((tx) =>
      guardarDistribuciones(tx, id, ahora, agrupacion, distribuciones),
    );
  }

  guardarCravingPorUnidad(
    id: string,
    ahora: Date,
    filas: CalculoIndicadoresClinicos['cravingPorUnidad'],
    umbral: number,
  ): Promise<void> {
    return this.enTransaccion((tx) =>
      guardarCravingPorUnidad(tx, id, ahora, filas, umbral),
    );
  }

  guardarAsociacion(
    id: string,
    ahora: Date,
    asociacion: CalculoIndicadoresClinicos['asociacion'],
    minimo: number,
  ): Promise<void> {
    return this.enTransaccion((tx) =>
      guardarAsociacion(tx, id, ahora, asociacion, minimo),
    );
  }

  private enTransaccion(
    guardar: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    return this.prisma.$transaction(guardar, {
      timeout: configuracionRecalculo().timeoutMs,
    });
  }
}
