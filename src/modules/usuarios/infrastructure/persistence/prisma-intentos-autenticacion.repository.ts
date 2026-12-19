import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { FalloOperacionUsuarioException } from '../../application/ports/errores-operacion-usuarios';
import type { EstadoIntentosAutenticacion } from '../../domain/policies/intentos-autenticacion.policy';
import {
  IntentosAutenticacionRepository,
  type IntentoAutenticacionTransaccion,
} from '../../domain/repositories/intentos-autenticacion.repository';
import { UsuarioMapper } from '../mappers/user.mapper';
import { SesionMapper } from '../mappers/sesion.mapper';
import { claveIntentosAutenticacion } from '../security/clave-intentos-autenticacion';

/** El restablecimiento RF-07 utiliza el mismo candado y reinicio de correo. */
export async function bloquearClaveAutenticacion(
  tx: Prisma.TransactionClient,
  clave: string,
): Promise<void> {
  await tx.$queryRaw`SELECT true AS bloqueado FROM pg_advisory_xact_lock(hashtextextended('rf02:' || ${clave}, 0))`;
}

export async function reiniciarIntentosCorreo(
  tx: Prisma.TransactionClient,
  clave: string,
): Promise<void> {
  await tx.$executeRaw`DELETE FROM usuario.intentos_autenticacion WHERE clave_hash = ${clave} AND tipo = 'CORREO'`;
}

@Injectable()
export class PrismaIntentosAutenticacionRepository implements IntentosAutenticacionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ejecutar<T>(
    correo: string,
    ip: string,
    accion: (tx: IntentoAutenticacionTransaccion) => Promise<T>,
  ): Promise<T> {
    const claveCorreo = claveIntentosAutenticacion('CORREO', correo);
    const claveIp = claveIntentosAutenticacion('IP', ip);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Orden estable para compartir correo o IP sin interbloqueos entre solicitudes.
          for (const clave of [claveCorreo, claveIp].sort()) {
            await bloquearClaveAutenticacion(tx, clave);
          }
          const [reloj] = await tx.$queryRaw<
            { ahora: Date }[]
          >`SELECT clock_timestamp() AS ahora`;
          const filas = await tx.$queryRaw<
            (EstadoIntentosAutenticacion & { clave_hash: string })[]
          >`
          SELECT clave_hash, fallos, inicio_ventana AS "inicioVentana", pausa_hasta AS "pausaHasta"
          FROM usuario.intentos_autenticacion WHERE clave_hash IN (${claveCorreo}, ${claveIp})`;
          return accion({
            ahora: reloj.ahora,
            correo:
              filas.find((fila) => fila.clave_hash === claveCorreo) ?? null,
            ip: filas.find((fila) => fila.clave_hash === claveIp) ?? null,
            obtenerAhora: async () => {
              const [actual] = await tx.$queryRaw<
                { ahora: Date }[]
              >`SELECT clock_timestamp() AS ahora`;
              return actual.ahora;
            },
            buscarUsuario: async () => {
              const usuario = await tx.usuarios.findUnique({
                where: { correo_electronico: correo },
              });
              return usuario ? UsuarioMapper.toDomain(usuario) : null;
            },
            obtenerConsentimientoVigente: async () => {
              const consentimiento = await tx.consentimientos.findFirst({
                where: { vigente: true },
                select: { id_consentimiento: true },
              });
              return consentimiento?.id_consentimiento ?? null;
            },
            crearSesion: async (sesion) => {
              const data = SesionMapper.toPrisma(
                sesion,
              ) as Prisma.sesionesUncheckedCreateInput;
              await tx.sesiones.create({ data });
            },
            registrarFallos: async (estadoCorreo, estadoIp) => {
              await this.guardar(tx, claveCorreo, 'CORREO', estadoCorreo);
              await this.guardar(tx, claveIp, 'IP', estadoIp);
            },
            reiniciarCorreo: () => reiniciarIntentosCorreo(tx, claveCorreo),
          });
        },
        { maxWait: 10_000, timeout: 30_000 },
      );
    } catch (cause) {
      if (cause instanceof ExcepcionDominio) throw cause;
      throw new FalloOperacionUsuarioException(
        'FALLO_INTERNO',
        'No fue posible procesar la solicitud en este momento. Intente nuevamente más tarde.',
        'AUTENTICACION_NO_DISPONIBLE',
        cause,
      );
    }
  }

  private async guardar(
    tx: Prisma.TransactionClient,
    clave: string,
    tipo: 'CORREO' | 'IP',
    estado: EstadoIntentosAutenticacion,
  ): Promise<void> {
    await tx.$queryRaw`
      INSERT INTO usuario.intentos_autenticacion (clave_hash, tipo, fallos, inicio_ventana, pausa_hasta)
      VALUES (${clave}, ${tipo}, ${estado.fallos}, ${estado.inicioVentana}, ${estado.pausaHasta})
      ON CONFLICT (clave_hash) DO UPDATE SET
        fallos = EXCLUDED.fallos,
        inicio_ventana = EXCLUDED.inicio_ventana,
        pausa_hasta = EXCLUDED.pausa_hasta
      RETURNING fallos`;
  }

  async limpiarVencidos(ventanaMs: number): Promise<number> {
    return this.prisma.$executeRaw`
      WITH vencidos AS (
        SELECT clave_hash FROM usuario.intentos_autenticacion
        WHERE (pausa_hasta IS NOT NULL AND pausa_hasta <= clock_timestamp())
           OR (pausa_hasta IS NULL AND inicio_ventana <= clock_timestamp() - ${ventanaMs}::bigint * interval '1 millisecond')
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM usuario.intentos_autenticacion AS intentos
      USING vencidos WHERE intentos.clave_hash = vencidos.clave_hash`;
  }
}
