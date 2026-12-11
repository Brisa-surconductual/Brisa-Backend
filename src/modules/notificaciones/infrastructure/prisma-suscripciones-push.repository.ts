import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import type {
  NuevaSuscripcionPush,
  SuscripcionPush,
} from '../domain/push.types';
import { SuscripcionesPushRepository } from '../domain/repositories/suscripciones-push.repository';

interface FilaSuscripcion {
  id_suscripcion: string;
  id_usuario: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

@Injectable()
export class PrismaSuscripcionesPushRepository implements SuscripcionesPushRepository {
  constructor(private readonly prisma: PrismaService) {}

  async guardar(s: NuevaSuscripcionPush): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO notificaciones.suscripciones_push
        (id_usuario, endpoint, p256dh, auth, agente_usuario)
      VALUES (${s.idUsuario}::uuid, ${s.endpoint}, ${s.p256dh}, ${s.auth}, ${s.agenteUsuario})
      ON CONFLICT (endpoint) DO UPDATE SET
        id_usuario = EXCLUDED.id_usuario,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        agente_usuario = EXCLUDED.agente_usuario,
        ultima_verificacion_en = now()
    `;
  }

  async eliminarDeUsuario(idUsuario: string, endpoint: string): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM notificaciones.suscripciones_push
      WHERE id_usuario = ${idUsuario}::uuid AND endpoint = ${endpoint}
    `;
  }

  async eliminarPorEndpoint(endpoint: string): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM notificaciones.suscripciones_push WHERE endpoint = ${endpoint}
    `;
  }

  async verificar(idUsuario: string, endpoint: string): Promise<boolean> {
    const filas = await this.prisma.$queryRaw<{ id_suscripcion: string }[]>`
      UPDATE notificaciones.suscripciones_push
      SET ultima_verificacion_en = now()
      WHERE id_usuario = ${idUsuario}::uuid AND endpoint = ${endpoint}
      RETURNING id_suscripcion
    `;
    return filas.length > 0;
  }

  async listarDeUsuario(idUsuario: string): Promise<SuscripcionPush[]> {
    const filas = await this.prisma.$queryRaw<FilaSuscripcion[]>`
      SELECT id_suscripcion, id_usuario, endpoint, p256dh, auth
      FROM notificaciones.suscripciones_push
      WHERE id_usuario = ${idUsuario}::uuid
    `;
    return filas.map((f) => ({
      idSuscripcion: f.id_suscripcion,
      idUsuario: f.id_usuario,
      endpoint: f.endpoint,
      p256dh: f.p256dh,
      auth: f.auth,
    }));
  }
}
