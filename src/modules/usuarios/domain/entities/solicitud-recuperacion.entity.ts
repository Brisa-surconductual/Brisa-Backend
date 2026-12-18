import { randomUUID } from 'crypto';
import { EstadoCodigo } from '../enums/estado-codigo-enum';
import { CorreoElectronico } from '../value-objects/correo_electronico.vo';

export const MAX_INTENTOS_FALLIDOS_RECUPERACION = 5;

export class SolicitudRecuperacion {
  constructor(
    readonly idSolicitudRecuperacion: string,
    readonly correoElectronico: CorreoElectronico,
    readonly idUsuario: string,
    readonly direccionIp: string,
    readonly codigoHash: string,
    readonly fechaSolicitud: Date,
    readonly fechaExpiracion: Date,
    readonly estadoCodigo: EstadoCodigo = EstadoCodigo.ACTIVO,
    readonly intentosFallidos: number = 0,
  ) {}

  static crear(
    correoElectronico: CorreoElectronico,
    dirrecionIp: string,
    idUsuario: string,
    codigoHash: string,
    ahora: Date = new Date(),
  ): SolicitudRecuperacion {
    return new SolicitudRecuperacion(
      randomUUID(),
      correoElectronico,
      idUsuario,
      dirrecionIp,
      codigoHash,
      ahora,
      new Date(ahora.getTime() + 15 * 60 * 1000),
      EstadoCodigo.ACTIVO,
    );
  }

  marcarComoExpirada(): SolicitudRecuperacion {
    return new SolicitudRecuperacion(
      this.idSolicitudRecuperacion,
      this.correoElectronico,
      this.idUsuario,
      this.direccionIp,
      this.codigoHash,
      this.fechaSolicitud,
      this.fechaExpiracion,
      EstadoCodigo.EXPIRADO,
      this.intentosFallidos,
    );
  }

  marcarComoUsada(): SolicitudRecuperacion {
    return new SolicitudRecuperacion(
      this.idSolicitudRecuperacion,
      this.correoElectronico,
      this.idUsuario,
      this.direccionIp,
      this.codigoHash,
      this.fechaSolicitud,
      this.fechaExpiracion,
      EstadoCodigo.USADO,
      this.intentosFallidos,
    );
  }

  estaExpirada(ahora: Date = new Date()): boolean {
    return ahora >= this.fechaExpiracion;
  }

  esValida(ahora: Date = new Date()): boolean {
    return (
      this.estadoCodigo === EstadoCodigo.ACTIVO &&
      this.intentosFallidos < MAX_INTENTOS_FALLIDOS_RECUPERACION &&
      !this.estaExpirada(ahora)
    );
  }
}
