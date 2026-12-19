import { Injectable } from '@nestjs/common';
import { PrismaService } from 'prisma/prisma.service';
import { MAX_INTENTOS_FALLIDOS_RECUPERACION } from '../../domain/entities/solicitud-recuperacion.entity';
import { SolicitudRecuperacionMapper } from '../mappers/solicitud-recuperacion.mapper';
import { EstadoCodigo } from '../../domain/enums/estado-codigo-enum';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import type { SolicitudRecuperacionTransaccion } from '../../domain/repositories/solicitud-recuperacion-transaccion';
import type { RestablecimientoRecuperacionTransaccion } from '../../domain/repositories/restablecimiento-recuperacion-transaccion';
import type { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { FalloOperacionUsuarioException } from '../../application/ports/errores-operacion-usuarios';
import {
  bloquearClaveAutenticacion,
  reiniciarIntentosCorreo,
} from './prisma-intentos-autenticacion.repository';
import { claveIntentosAutenticacion } from '../security/clave-intentos-autenticacion';

// Las solicitudes concurrentes esperan el candado por correo y, al restablecer,
// la transacción incluye el cálculo del hash de la nueva contraseña.
const OPCIONES_TRANSACCION_RECUPERACION = {
  maxWait: 10_000,
  timeout: 20_000,
};

@Injectable()
export class PrismaSolicitudRecuperacionRepository implements RecuperacionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ejecutarRestablecimiento(
    correo: string,
    ejecutar: (tx: RestablecimientoRecuperacionTransaccion) => Promise<boolean>,
  ): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // El mismo candado que la emisión impide consumir un código reemplazado.
        await tx.$queryRaw`SELECT true AS bloqueado FROM pg_advisory_xact_lock(hashtextextended('rf07:' || ${correo}, 0))`;
        const claveCorreo = claveIntentosAutenticacion('CORREO', correo);
        await bloquearClaveAutenticacion(tx, claveCorreo);
        const [cuenta] = await tx.$queryRaw<
          { idUsuario: string; estado: EstadoCuenta }[]
        >`
          SELECT id_usuario AS "idUsuario", estado_cuenta::text AS estado
          FROM usuario.usuarios WHERE lower(btrim(correo_electronico)) = ${correo}
          ORDER BY fecha_registro, id_usuario LIMIT 1 FOR UPDATE`;
        if (!cuenta) return false;

        const [fila] = await tx.$queryRaw<
          Parameters<typeof SolicitudRecuperacionMapper.toDomain>[0][]
        >`
          SELECT id_solicitud, correo_electronico, id_usuario, direccion_ip,
                 codigo_hash, fecha_solicitud, fecha_expiracion,
                 estado_codigo::text AS estado_codigo, intentos_fallidos
          FROM usuario.solicitudes_recuperacion
          WHERE lower(btrim(correo_electronico)) = ${correo}
            AND id_usuario = ${cuenta.idUsuario}::uuid
            AND estado_codigo = 'ACTIVO' AND codigo_hash IS NOT NULL
            AND fecha_expiracion IS NOT NULL
          FOR UPDATE`;
        const [reloj] = await tx.$queryRaw<{ ahora: Date }[]>`
          SELECT clock_timestamp() AS ahora`;

        return ejecutar({
          ahora: reloj.ahora,
          estadoCuenta: cuenta.estado,
          solicitud: fila ? SolicitudRecuperacionMapper.toDomain(fila) : null,
          registrarFallo: async (solicitud) => {
            const actualizadas = await tx.$executeRaw`
              UPDATE usuario.solicitudes_recuperacion
              SET intentos_fallidos = intentos_fallidos + 1,
                  estado_codigo = CASE
                    WHEN intentos_fallidos + 1 >= ${MAX_INTENTOS_FALLIDOS_RECUPERACION}
                    THEN 'EXPIRADO'::usuario.estado_codigo_enum
                    ELSE estado_codigo END
              WHERE id_solicitud = ${solicitud.idSolicitudRecuperacion}::uuid
                AND estado_codigo = 'ACTIVO'
                AND intentos_fallidos < ${MAX_INTENTOS_FALLIDOS_RECUPERACION}`;
            if (actualizadas !== 1)
              throw new Error('No se pudo registrar el fallo de recuperación.');
          },
          guardarRestablecimiento: async (solicitud, contrasenaHash) => {
            const usuarios = await tx.$executeRaw`
              UPDATE usuario.usuarios
              SET contrasena_hash = ${contrasenaHash}, fecha_actualizacion = clock_timestamp()
              WHERE id_usuario = ${solicitud.idUsuario}::uuid AND estado_cuenta = 'ACTIVA'`;
            if (usuarios !== 1)
              throw new Error('No se pudo actualizar la credencial.');
            const codigos = await tx.$executeRaw`
              UPDATE usuario.solicitudes_recuperacion
              SET estado_codigo = 'USADO'
              WHERE id_solicitud = ${solicitud.idSolicitudRecuperacion}::uuid
                AND estado_codigo = 'ACTIVO'`;
            if (codigos !== 1)
              throw new Error('No se pudo consumir el código de recuperación.');
            await reiniciarIntentosCorreo(tx, claveCorreo);
          },
        });
      }, OPCIONES_TRANSACCION_RECUPERACION);
    } catch (cause) {
      if (cause instanceof ExcepcionDominio) throw cause;
      throw new FalloOperacionUsuarioException(
        'FALLO_INTERNO',
        'No fue posible actualizar la contraseña en este momento. Intente nuevamente más tarde.',
        'RESTABLECIMIENTO_NO_DISPONIBLE',
        cause,
      );
    }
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
      }, OPCIONES_TRANSACCION_RECUPERACION);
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
