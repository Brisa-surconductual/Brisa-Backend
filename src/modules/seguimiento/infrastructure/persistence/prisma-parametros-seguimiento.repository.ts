import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ParametrosVigentesPort } from '../../application/ports/parametros-vigentes.port';
import { PersistenciaParametrosSeguimientoError } from '../../application/ports/persistencia-parametros-seguimiento.error';
import {
  ParametroSeguimientoError,
  type CodigoParametroSeguimiento,
} from '../../domain/exceptions/parametro-seguimiento.error';
import type {
  CambioParametroSeguimiento,
  ParametrosVigentes,
  ParametroSeguimiento,
  TipoParametro,
} from '../../domain/parametros-seguimiento';
import {
  ParametrosSeguimientoRepository,
  type SolicitudActualizarParametro,
} from '../../domain/repositories/parametros-seguimiento.repository';
import { tiposParametro } from '../../domain/value-objects/valor-parametro-seguimiento';

const rechazos: ReadonlyMap<unknown, CodigoParametroSeguimiento> = new Map([
  ['SG400', 'VALOR_UMBRAL_INVALIDO'],
  ['SG403', 'ACCESO_DENEGADO'],
  ['SG404', 'TIPO_UMBRAL_NO_EXISTE'],
  ['SG409', 'CONFLICTO_CONCURRENCIA_UMBRAL'],
]);

function codigoSql(error: unknown): unknown {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2010'
  )
    return undefined;
  const detalle = error.meta?.driverAdapterError as
    { cause?: { originalCode?: unknown } } | undefined;
  return detalle?.cause?.originalCode ?? error.meta?.code;
}

@Injectable()
export class PrismaParametrosSeguimientoRepository
  implements ParametrosSeguimientoRepository, ParametrosVigentesPort
{
  constructor(private readonly prisma: PrismaService) {}

  listar(): Promise<ParametroSeguimiento[]> {
    return this.prisma.$queryRaw<ParametroSeguimiento[]>`
      SELECT tipo_parametro::text AS tipo_parametro, valor, unidad_medida, fecha_actualizacion
      FROM seguimiento.parametros
      ORDER BY seguimiento.parametros.tipo_parametro
    `.catch((cause: unknown) => {
      throw new PersistenciaParametrosSeguimientoError(cause);
    });
  }

  async obtener(tipo: TipoParametro): Promise<ParametroSeguimiento | null> {
    try {
      const [parametro] = await this.prisma.$queryRaw<ParametroSeguimiento[]>`
        SELECT tipo_parametro::text AS tipo_parametro, valor, unidad_medida, fecha_actualizacion
        FROM seguimiento.parametros
        WHERE tipo_parametro = ${tipo}::seguimiento.tipo_parametro_enum
      `;
      return parametro ?? null;
    } catch (cause) {
      throw new PersistenciaParametrosSeguimientoError(cause);
    }
  }

  async actualizar(
    solicitud: SolicitudActualizarParametro,
  ): Promise<CambioParametroSeguimiento> {
    try {
      const nuevo = JSON.stringify(solicitud.valorNuevo);
      const esperado =
        JSON.stringify(solicitud.valorAnteriorEsperado) ?? 'null';
      const [resultado] = await this.prisma.$queryRaw<
        CambioParametroSeguimiento[]
      >`
        SELECT c.r_tipo_parametro::text AS tipo_parametro, c.r_valor AS valor,
          p.unidad_medida, c.r_fecha_actualizacion AS fecha_actualizacion,
          ${esperado}::jsonb AS valor_anterior,
          c.r_valor IS DISTINCT FROM ${esperado}::jsonb AS cambio_aplicado
        FROM seguimiento.fn_actualizar_parametro(
          ${solicitud.tipo}::text, ${nuevo}::jsonb,
          ${esperado}::jsonb, ${solicitud.idAdministrativo}::uuid
        ) AS c
        JOIN seguimiento.parametros AS p ON p.tipo_parametro = c.r_tipo_parametro
      `;
      if (!resultado)
        throw new Error('La actualización no devolvió el parámetro.');
      return resultado;
    } catch (cause) {
      const rechazo = rechazos.get(codigoSql(cause));
      if (rechazo) throw new ParametroSeguimientoError(rechazo, cause);
      throw new PersistenciaParametrosSeguimientoError(cause);
    }
  }

  async obtenerSnapshot(): Promise<ParametrosVigentes> {
    try {
      const [fila] = await this.prisma.$queryRaw<
        { parametros: ParametrosVigentes }[]
      >`
        SELECT seguimiento.fn_parametros_vigentes() AS parametros
      `;
      if (
        !fila ||
        !tiposParametro.every((tipo) => Object.hasOwn(fila.parametros, tipo))
      )
        throw new Error(
          'El catálogo de parámetros de seguimiento está incompleto.',
        );
      return structuredClone(fila.parametros);
    } catch (cause) {
      throw new PersistenciaParametrosSeguimientoError(cause);
    }
  }
}
