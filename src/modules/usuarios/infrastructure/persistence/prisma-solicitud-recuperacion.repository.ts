import { Injectable } from '@nestjs/common';
import { PrismaService } from 'prisma/prisma.service';
import { SolicitudRecuperacion } from '../../domain/entities/solicitud-recuperacion.entity';
import { SolicitudRecuperacionMapper } from '../mappers/solicitud-recuperacion.mapper';
import { EstadoCodigo } from '../../domain/enums/estado-codigo-enum';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import type { SolicitudRecuperacionTransaccion } from '../../domain/repositories/solicitud-recuperacion-transaccion';
import type { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { FalloOperacionUsuarioException } from '../../application/ports/errores-operacion-usuarios';
import { RecoveryCodeHasher } from '../../application/ports/recovery-code-hasher';

@Injectable()
export class PrismaSolicitudRecuperacionRepository implements RecuperacionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recoveryCodeHasher: RecoveryCodeHasher,
  ) {}

  async actualizar(solicitud: SolicitudRecuperacion): Promise<void> {
    await this.prisma.solicitudes_recuperacion.update({
      where: {
        id_solicitud: solicitud.idSolicitudRecuperacion,
      },
      data: SolicitudRecuperacionMapper.toPrisma(solicitud),
    });
  }

  async buscarPorCodigo(codigo: string): Promise<SolicitudRecuperacion | null> {
    const codigoHash = await this.recoveryCodeHasher.hash(codigo.toString());

    const solicitud = await this.prisma.solicitudes_recuperacion.findFirst({
      where: {
        codigo_hash: codigoHash,
        estado_codigo: EstadoCodigo.ACTIVO,
        fecha_expiracion: {
          gt: new Date(),
        },
      },
    });

    return solicitud ? SolicitudRecuperacionMapper.toDomain(solicitud) : null;
  }

  async ejecutarSolicitud<T>(
    correo: string,
    ejecutar: (tx: SolicitudRecuperacionTransaccion) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Serializa también las solicitudes de distintas IP e instancias.
        await tx.$queryRaw`SELECT true AS bloqueado FROM pg_advisory_xact_lock(hashtextextended('rf07:' || ${correo}, 0))`;
        // Consultar el reloj después de esperar el candado.
        const [reloj] = await tx.$queryRaw<
          { ahora: Date }[]
        >`SELECT clock_timestamp() AS ahora`;
        const [cuenta] = await tx.$queryRaw<
          { idUsuario: string; correo: string; estado: EstadoCuenta }[]
        >`
                    SELECT id_usuario AS "idUsuario", correo_electronico AS correo, estado_cuenta::text AS estado
                    FROM usuario.usuarios WHERE lower(btrim(correo_electronico)) = ${correo}
                    ORDER BY fecha_registro, id_usuario LIMIT 1 FOR SHARE`;
        const intentos = await tx.$queryRaw<
          { fecha: Date; direccionIp: string }[]
        >`
                    SELECT fecha_solicitud AS fecha, regexp_replace(direccion_ip, '^::ffff:', '') AS "direccionIp"
                    FROM usuario.solicitudes_recuperacion
                    WHERE lower(btrim(correo_electronico)) = ${correo}
                      AND fecha_solicitud > ${reloj.ahora}::timestamptz - interval '24 hours'`;
        return ejecutar({
          ahora: reloj.ahora,
          cuenta: cuenta ?? null,
          intentos,
          registrarSinCodigo: async (direccionIp) => {
            await tx.$executeRaw`
                            INSERT INTO usuario.solicitudes_recuperacion
                                (correo_electronico, direccion_ip, id_usuario, fecha_solicitud, estado_codigo)
                            VALUES (${correo}, ${direccionIp}, ${cuenta?.idUsuario ?? null}::uuid, ${reloj.ahora}, NULL)`;
          },
          invalidarCodigos: async () => {
            await tx.$executeRaw`
                            UPDATE usuario.solicitudes_recuperacion SET estado_codigo = 'EXPIRADO'
                            WHERE lower(btrim(correo_electronico)) = ${correo} AND estado_codigo = 'ACTIVO'`;
          },
          guardarCodigo: async (solicitud) => {
            const insertadas = await tx.$executeRaw`
                            INSERT INTO usuario.solicitudes_recuperacion
                                (id_solicitud, correo_electronico, id_usuario, direccion_ip, codigo_hash,
                                 fecha_solicitud, fecha_expiracion, estado_codigo)
                            VALUES (${solicitud.idSolicitudRecuperacion}::uuid, ${correo}, ${solicitud.idUsuario}::uuid,
                                    ${solicitud.direccionIp}, ${solicitud.codigoHash}, ${solicitud.fechaSolicitud},
                                    ${solicitud.fechaExpiracion}, 'ACTIVO')
                            ON CONFLICT (codigo_hash) DO NOTHING`;
            return insertadas === 1;
          },
        });
      });
    } catch (cause) {
      if (cause instanceof ExcepcionDominio) throw cause;
      throw new FalloOperacionUsuarioException(
        'NO_DISPONIBLE',
        'No fue posible procesar la solicitud de recuperación.',
        'RECUPERACION_NO_DISPONIBLE',
        cause,
      );
    }
  }

  async expirarCodigosVencidos(): Promise<number> {
    const resultado = await this.prisma.solicitudes_recuperacion.updateMany({
      where: {
        estado_codigo: EstadoCodigo.ACTIVO,
        fecha_expiracion: {
          lt: new Date(),
        },
      },
      data: {
        estado_codigo: EstadoCodigo.EXPIRADO,
      },
    });

    return resultado.count;
  }
}
