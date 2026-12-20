import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  InteraccionesGamificacionPort,
  InteraccionesUsuarioPort,
} from '../../application/ports/interacciones-usuario.port';

/** Días con interacción desde lo que M-05 ya consolidó (RF-53, RF-54) más M-06. */
@Injectable()
export class PrismaInteraccionesUsuarioRepository implements InteraccionesUsuarioPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gamificacion: InteraccionesGamificacionPort,
  ) {}

  async diasConInteraccion(
    idUsuario: string,
    hasta: string,
  ): Promise<string[]> {
    const [consolidados, gamificacion] = await Promise.all([
      this.prisma.$queryRaw<{ dia: string }[]>`
        SELECT d::text AS dia FROM (
          SELECT (fecha_inicio AT TIME ZONE 'America/Bogota')::date AS d
          FROM seguimiento.sesiones_chat WHERE id_usuario = ${idUsuario}::uuid
          UNION
          SELECT fecha_local AS d
          FROM seguimiento.entradas_diario WHERE id_usuario = ${idUsuario}::uuid
          UNION
          -- Un reporte excluido por RF-57 (fuera de rango, unidad terminada) sigue siendo uso de la app.
          SELECT fecha_dia_local AS d
          FROM seguimiento.variables_sesion
          WHERE id_usuario = ${idUsuario}::uuid AND codigo_variable = 'FRECUENCIA_VAPEO'
        ) x WHERE d <= ${hasta}::date`,
      this.gamificacion.diasConInteraccion(idUsuario, hasta),
    ]);
    return [
      ...new Set([...consolidados.map(({ dia }) => dia), ...gamificacion]),
    ].sort();
  }

  async instantesConInteraccion(
    idUsuario: string,
    hasta: Date,
  ): Promise<Date[]> {
    const [consolidados, gamificacion] = await Promise.all([
      this.prisma.$queryRaw<{ instante: Date }[]>`
        SELECT instante FROM (
          SELECT fecha_inicio AS instante
          FROM seguimiento.sesiones_chat WHERE id_usuario = ${idUsuario}::uuid
          UNION ALL
          SELECT fecha_hora_registro
          FROM seguimiento.entradas_diario WHERE id_usuario = ${idUsuario}::uuid
          UNION ALL
          SELECT CASE WHEN fecha_corregida THEN fecha_creacion_origen ELSE timestamp_interaccion END
          FROM seguimiento.variables_sesion
          WHERE id_usuario = ${idUsuario}::uuid AND codigo_variable = 'FRECUENCIA_VAPEO'
        ) x WHERE instante <= ${hasta}`,
      this.gamificacion.instantesConInteraccion(idUsuario, hasta),
    ]);
    return [...consolidados.map(({ instante }) => instante), ...gamificacion];
  }
}
