import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import type {
  ParametrosNotificacion,
  TipoParametro,
} from '../domain/parametros.types';
import { ParametrosNotificacionRepository } from '../domain/repositories/parametros-notificacion.repository';

@Injectable()
export class PrismaParametrosNotificacionRepository implements ParametrosNotificacionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async obtener(): Promise<ParametrosNotificacion> {
    const filas = await this.prisma.$queryRaw<
      { tipo: TipoParametro; valor: unknown }[]
    >`SELECT tipo, valor FROM notificaciones.parametros_notificacion`;
    // La migración siembra las tres filas; sin ellas no se asume nada.
    if (filas.length !== 3)
      throw new Error('La configuración de notificaciones está incompleta.');
    return Object.fromEntries(
      filas.map((f) => [f.tipo, f.valor]),
    ) as ParametrosNotificacion;
  }

  async actualizar<T extends TipoParametro>(
    actor: string,
    tipo: T,
    decidir: (vigente: ParametrosNotificacion[T]) => ParametrosNotificacion[T],
  ) {
    return await this.prisma.$transaction(
      async (tx) => {
        const [actual] = await tx.$queryRaw<
          { valor: ParametrosNotificacion[T] }[]
        >`SELECT valor FROM notificaciones.parametros_notificacion
          WHERE tipo = ${tipo} FOR UPDATE`;
        if (!actual)
          throw new Error(
            'La configuración de notificaciones está incompleta.',
          );

        const vigente = decidir(actual.valor);
        const [fila] = await tx.$queryRaw<{ actualizado_en: Date }[]>`
          UPDATE notificaciones.parametros_notificacion SET
            valor = ${JSON.stringify(vigente)}::jsonb,
            actualizado_en = clock_timestamp(),
            actualizado_por = ${actor}::uuid
          WHERE tipo = ${tipo}
          RETURNING actualizado_en`;
        return {
          anterior: actual.valor,
          vigente,
          actualizadoEn: fila.actualizado_en,
        };
      },
      // Quien espera el bloqueo debe leer el valor ya guardado por el otro.
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
