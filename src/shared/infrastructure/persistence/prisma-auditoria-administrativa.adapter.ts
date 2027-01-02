import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  AuditoriaAdministrativaPort,
  EventoAuditoriaAdministrativa,
} from '../../application/ports/auditoria-administrativa.port';

/**
 * Adaptador de RF-123 sobre la función existente
 * administrativo.fn_registrar_auditoria (migración M-8, sección 17.1). No crea
 * tablas ni escribe directamente en la bitácora; la inmutabilidad la garantizan
 * los triggers trg_bitacora_inmutable y trg_bitacora_no_truncate.
 *
 * Sin severidad explícita se usa `BAJA`, el valor por defecto de la función
 * (RF-123 no la define para las consultas).
 */
@Injectable()
export class PrismaAuditoriaAdministrativaAdapter extends AuditoriaAdministrativaPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async registrar(evento: EventoAuditoriaAdministrativa): Promise<string> {
    return this.registrarEn(this.prisma, evento);
  }

  async registrarEn(
    tx: Prisma.TransactionClient,
    evento: EventoAuditoriaAdministrativa,
  ): Promise<string> {
    const filas = await tx.$queryRaw<{ id_auditoria: string }[]>`
      SELECT administrativo.fn_registrar_auditoria(
        p_id_admin => ${evento.actor.idUsuario}::uuid,
        p_id_sesion => ${evento.actor.idSesionAutenticacion}::uuid,
        p_accion => ${evento.accion}::administrativo.accion_admin_enum,
        p_recurso => ${evento.recursoAfectado}::varchar,
        p_id_recurso => ${evento.idRecurso}::uuid,
        p_id_participante => ${evento.idParticipante}::uuid,
        p_ip => ${evento.actor.direccionIp}::varchar,
        p_estado => ${evento.estado}::administrativo.estado_accion_enum,
        p_severidad => ${evento.severidad ?? 'BAJA'}::administrativo.severidad_auditoria_enum,
        p_detalle => ${JSON.stringify(evento.detalle)}::jsonb,
        p_diferido => false
      )::text AS id_auditoria`;
    const id = filas[0]?.id_auditoria;
    if (typeof id !== 'string' || id.length === 0)
      throw new Error('La bitácora no devolvió el identificador del registro.');
    return id;
  }
}
