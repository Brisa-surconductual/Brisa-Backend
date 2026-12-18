import { SolicitudRecuperacion } from '../../domain/entities/solicitud-recuperacion.entity';
import { EstadoCodigo } from '../../domain/enums/estado-codigo-enum';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';
import type { $Enums } from '@prisma/client';

export class SolicitudRecuperacionMapper {
  static toDomain(solicitud: {
    id_solicitud: string;
    correo_electronico: string;
    id_usuario: string | null;
    direccion_ip: string;
    codigo_hash: string | null;
    fecha_solicitud: Date;
    fecha_expiracion: Date | null;
    estado_codigo: $Enums.estado_codigo_enum | null;
    intentos_fallidos: number;
  }): SolicitudRecuperacion {
    if (
      !solicitud.id_usuario ||
      !solicitud.codigo_hash ||
      !solicitud.fecha_expiracion ||
      !solicitud.estado_codigo
    ) {
      throw new Error(
        'Solicitud de recuperación inválida: faltan campos requeridos.',
      );
    }

    return new SolicitudRecuperacion(
      solicitud.id_solicitud,
      new CorreoElectronico(solicitud.correo_electronico),
      solicitud.id_usuario,
      solicitud.direccion_ip,
      solicitud.codigo_hash,
      solicitud.fecha_solicitud,
      solicitud.fecha_expiracion,
      solicitud.estado_codigo as unknown as EstadoCodigo,
      solicitud.intentos_fallidos,
    );
  }
}
