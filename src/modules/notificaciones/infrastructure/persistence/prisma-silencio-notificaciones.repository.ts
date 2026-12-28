import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { EventoGraduacionSimbolica } from '../../../../shared/application/contracts/graduacion-simbolica';
import {
  SilencioNotificacionesRepository,
  type ResultadoMarcaSilencio,
} from '../../domain/repositories/silencio-notificaciones.repository';

@Injectable()
export class PrismaSilencioNotificacionesRepository implements SilencioNotificacionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async marcar(
    evento: EventoGraduacionSimbolica,
  ): Promise<ResultadoMarcaSilencio> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT notificaciones.fn_bloquear_silencio(${evento.id_usuario}::uuid)`;
        const [usuario] = await tx.$queryRaw<{ es_estudiante: boolean }[]>`
        SELECT es_estudiante FROM notificaciones.fn_estado_destinatario_motor(${evento.id_usuario}::uuid)`;
        if (!usuario) return 'NO_ENCONTRADO';
        if (!usuario.es_estudiante) return 'NO_ESTUDIANTE';
        await tx.$executeRaw`INSERT INTO notificaciones.usuarios_silenciados(id_usuario,id_evento_graduacion,fecha_graduacion)
        VALUES(${evento.id_usuario}::uuid,${evento.id_evento_graduacion}::uuid,${new Date(evento.fecha_graduacion)}::timestamptz)
        ON CONFLICT DO NOTHING`;
        const [marca] = await tx.$queryRaw<{ id_usuario: string }[]>`
        SELECT id_usuario FROM notificaciones.usuarios_silenciados WHERE id_usuario=${evento.id_usuario}::uuid`;
        const [otro] = await tx.$queryRaw<{ id_usuario: string }[]>`
        SELECT id_usuario FROM notificaciones.usuarios_silenciados WHERE id_evento_graduacion=${evento.id_evento_graduacion}::uuid`;
        return marca &&
          (!otro || otro.id_usuario === evento.id_usuario.toLowerCase())
          ? 'MARCADO'
          : 'EVENTO_AJENO';
      },
      { timeout: 30_000, maxWait: 15_000 },
    );
  }

  async cancelarPendientes(idUsuario: string): Promise<number> {
    const [resultado] = await this.prisma.$queryRaw<{ canceladas: number }[]>`
      SELECT notificaciones.fn_cancelar_notificaciones_graduacion(${idUsuario}::uuid) AS canceladas`;
    return resultado.canceladas;
  }

  async silenciados(idsUsuario: string[]): Promise<Set<string>> {
    if (!idsUsuario.length) return new Set();
    const filas = await this.prisma.$queryRaw<{ id_usuario: string }[]>`
      SELECT id_usuario FROM unnest(${idsUsuario}::uuid[]) AS usuarios(id_usuario)
      WHERE notificaciones.fn_usuario_silenciado(id_usuario)`;
    return new Set(filas.map((fila) => fila.id_usuario));
  }
}
