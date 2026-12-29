import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import {
  CapituloConDependenciasException,
  CapituloNoEncontradoException,
  OrdenDuplicadoException,
} from '../../domain/exceptions/estructura-narrativa.exceptions';
import {
  CapituloRepository,
  type CapituloConUso,
  type NuevoOrden,
  type PosicionCapitulo,
} from '../../domain/repositories/capitulo.repository';
import { PrismaGamificacionRepository } from './prisma-gamificacion.repository';

import { comprobarSecuencia } from './secuencia-capitulos';

const SELECCION = {
  id_capitulo: true,
  id_fase: true,
  orden_capitulo: true,
  mapeo: { select: { id_cronograma: true } },
} as const;

interface Fila {
  id_capitulo: string;
  id_fase: string;
  orden_capitulo: number;
  mapeo: { id_cronograma: string }[];
}

const REGLAS: Readonly<Record<string, new () => Error>> = {
  P2002: OrdenDuplicadoException,
  P2003: CapituloConDependenciasException,
  P2025: CapituloNoEncontradoException,
};

/**
 * La restricción diferida falla al confirmar la transacción, y ese error llega
 * del adaptador sin código de Prisma, solo con el de PostgreSQL.
 */
function codigoDe(error: unknown): string {
  const { code, cause } = (error ?? {}) as {
    code?: string;
    cause?: { originalCode?: string; cause?: { originalCode?: string } };
  };
  const sql = cause?.originalCode ?? cause?.cause?.originalCode;
  return sql === '23505' ? 'P2002' : (code ?? '');
}

@Injectable()
export class PrismaCapituloRepository
  extends PrismaGamificacionRepository
  implements CapituloRepository
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  listar(): Promise<CapituloConUso[]> {
    return this.degradable(async () => {
      // El enum de la fase ordena INICIO, DESARROLLO, CIERRE.
      const filas = await this.prisma.capitulo.findMany({
        select: SELECCION,
        orderBy: [{ id_fase: 'asc' }, { orden_capitulo: 'asc' }],
      });
      return this.conUso(filas);
    });
  }

  buscar(idCapitulo: string): Promise<CapituloConUso | null> {
    return this.degradable(async () => {
      const fila = await this.prisma.capitulo.findUnique({
        where: { id_capitulo: idCapitulo },
        select: SELECCION,
      });
      return fila ? (await this.conUso([fila]))[0] : null;
    });
  }

  crear({ fase, ordenCapitulo }: PosicionCapitulo): Promise<CapituloConUso> {
    return this.escribir(async () => {
      const fila = await this.prisma.capitulo.create({
        data: { id_fase: fase, orden_capitulo: ordenCapitulo },
        select: SELECCION,
      });
      return (await this.conUso([fila]))[0];
    });
  }

  actualizar(
    idCapitulo: string,
    { fase, ordenCapitulo }: Partial<PosicionCapitulo>,
  ): Promise<CapituloConUso> {
    return this.escribir(async () => {
      const fila = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.capitulo'))`;
        const cambio = await tx.capitulo.update({
          where: { id_capitulo: idCapitulo },
          data: {
            id_fase: fase,
            orden_capitulo: ordenCapitulo,
            fecha_actualizacion: new Date(),
          },
          select: SELECCION,
        });
        await comprobarSecuencia(tx, [idCapitulo]);
        return cambio;
      });
      return (await this.conUso([fila]))[0];
    });
  }

  eliminar(idCapitulo: string): Promise<void> {
    return this.escribir(async () => {
      await this.prisma.capitulo.delete({
        where: { id_capitulo: idCapitulo },
      });
    });
  }

  reordenar(fase: FaseNarrativa, cambios: NuevoOrden[]): Promise<void> {
    return this.escribir(() =>
      this.prisma.$transaction(async (tx) => {
        // Dos reordenamientos a la vez se bloquearían fila a fila.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gamificacion.capitulo'))`;
        await tx.$executeRaw`SET CONSTRAINTS gamificacion.uq_capitulo_fase_orden DEFERRED`;
        for (const { idCapitulo, ordenCapitulo } of cambios) {
          await tx.capitulo.update({
            where: { id_capitulo: idCapitulo, id_fase: fase },
            data: {
              orden_capitulo: ordenCapitulo,
              fecha_actualizacion: new Date(),
            },
          });
        }
        await comprobarSecuencia(
          tx,
          cambios.map((c) => c.idCapitulo),
        );
      }),
    );
  }

  private escribir<T>(operacion: () => Promise<T>): Promise<T> {
    return this.degradable(async () => {
      try {
        return await operacion();
      } catch (error: unknown) {
        const Regla = REGLAS[codigoDe(error)];
        if (Regla) throw new Regla();
        throw error;
      }
    });
  }

  private async conUso(filas: Fila[]): Promise<CapituloConUso[]> {
    const completados = await this.prisma.semana_vivida.findMany({
      where: {
        id_capitulo: { in: filas.map((f) => f.id_capitulo) },
        fecha_completado: { not: null },
      },
      select: { id_capitulo: true },
      distinct: ['id_capitulo'],
    });
    const enUso = new Set(completados.map((c) => c.id_capitulo));
    return filas.map((f) => ({
      idCapitulo: f.id_capitulo,
      fase: f.id_fase as FaseNarrativa,
      ordenCapitulo: f.orden_capitulo,
      completado: enUso.has(f.id_capitulo),
      idsCronograma: f.mapeo.map((m) => m.id_cronograma),
    }));
  }
}
