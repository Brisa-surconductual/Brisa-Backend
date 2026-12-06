import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { HistorialDiarioException } from '../../application/exceptions/historial-diario.exception';
import { HistorialDiarioRepository } from '../../domain/repositories/historial-diario.repository';
import type {
  EntradaHistorialDiario,
  FiltrosHistorialDiario,
  HistorialDiario,
} from '../../domain/results/historial-diario';

type FilaEntrada = Omit<
  EntradaHistorialDiario,
  'estado_emocional' | 'fecha_hora_registro'
> & {
  codigo_estado: string;
  etiqueta_estado: string;
  fecha_hora_registro: Date;
  total: bigint;
};
type FilaHistorial = FilaEntrada | { id_entrada: null; total: bigint };

@Injectable()
export class PrismaHistorialDiarioRepository implements HistorialDiarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async tieneConsentimiento(idUsuario: string): Promise<boolean> {
    try {
      const [fila] = await this.prisma.$queryRaw<{ vigente: boolean }[]>`
        SELECT diario.consentimiento_vigente(${idUsuario}::uuid) AS vigente
      `;
      return fila?.vigente === true;
    } catch (error) {
      throw traducir(error);
    }
  }

  async obtenerTamanoPagina(): Promise<number> {
    try {
      const [config] = await this.prisma.$queryRaw<{ tamano: number }[]>`
        SELECT diario.parametro_entero('tamano_pagina') AS tamano
      `;
      return config.tamano;
    } catch (error) {
      throw traducir(error);
    }
  }

  async listar(
    idUsuario: string,
    pagina: number,
    tamano: number,
    filtros: FiltrosHistorialDiario,
  ): Promise<Pick<HistorialDiario, 'items' | 'total'>> {
    const historial = (
      numeroPagina: number,
      tamanoPagina: number,
    ) => Prisma.sql`
      diario.listar_historial(
        ${idUsuario}::uuid, ${numeroPagina}::integer, ${tamanoPagina}::integer,
        ${filtros.fecha_inicio}::date, ${filtros.fecha_fin}::date,
        ${filtros.codigo_estado}::varchar, ${filtros.nivel_deseo_consumo}::smallint
      )
    `;
    let filas: FilaHistorial[];
    try {
      // Si una página posterior está vacía, la primera fila filtrada recupera
      // el total en la misma instantánea, sin duplicar los filtros de la función.
      filas = await this.prisma.$queryRaw<FilaHistorial[]>`
        WITH pagina AS MATERIALIZED (SELECT * FROM ${historial(pagina, tamano)})
        SELECT pagina.*, conteo.total
        FROM (
          SELECT COALESCE(
            (SELECT total_entradas FROM pagina LIMIT 1),
            CASE WHEN ${pagina}::integer > 1 THEN (
              SELECT total_entradas FROM ${historial(1, 1)} LIMIT 1
            ) END,
            0::bigint
          ) AS total
        ) AS conteo
        LEFT JOIN pagina ON true
        ORDER BY pagina.fecha_hora_registro DESC, pagina.id_entrada DESC
      `;
    } catch (error) {
      throw traducir(error);
    }

    const items = filas
      .filter((fila): fila is FilaEntrada => fila.id_entrada !== null)
      .map((fila): EntradaHistorialDiario => ({
        id_entrada: fila.id_entrada,
        contenido_texto: fila.contenido_texto,
        conteo_palabras: fila.conteo_palabras,
        estado_emocional: {
          codigo_estado: fila.codigo_estado,
          etiqueta: fila.etiqueta_estado,
        },
        nivel_deseo_consumo: fila.nivel_deseo_consumo,
        deseo_no_seguro: fila.deseo_no_seguro,
        fecha_hora_registro: fila.fecha_hora_registro.toISOString(),
      }));
    return { items, total: Number(filas[0].total) };
  }
}

// DR002: estado emocional inexistente; DR010: parámetros rechazados por la
// función. Cualquier otro fallo es técnico y conserva su causa.
function traducir(error: unknown): HistorialDiarioException {
  let codigo: unknown;
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2010'
  ) {
    const adaptador = error.meta?.driverAdapterError as
      { cause?: { originalCode?: unknown } } | undefined;
    codigo = adaptador?.cause?.originalCode ?? error.meta?.code;
  }
  if (codigo === 'DR002')
    return new HistorialDiarioException('DIARIO_FILTRO_INVALIDO', {
      cause: error,
    });
  if (codigo === 'DR010')
    return new HistorialDiarioException('DIARIO_CONSULTA_INVALIDA', {
      cause: error,
    });
  return new HistorialDiarioException('DIARIO_HISTORIAL_NO_DISPONIBLE', {
    cause: error,
  });
}
