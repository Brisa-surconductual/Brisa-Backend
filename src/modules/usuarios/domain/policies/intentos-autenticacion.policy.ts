export interface LimitesIntentosAutenticacion {
  captchaCorreo: number;
  captchaIp: number;
  pausaCorreo: number;
  ventanaMs: number;
  pausaMs: number;
}

export const LIMITES_INTENTOS_AUTENTICACION: LimitesIntentosAutenticacion = {
  captchaCorreo: 3,
  captchaIp: 10,
  pausaCorreo: 8,
  ventanaMs: 15 * 60 * 1000,
  pausaMs: 15 * 60 * 1000,
};

export interface EstadoIntentosAutenticacion {
  fallos: number;
  inicioVentana: Date;
  pausaHasta: Date | null;
}

export class PoliticaIntentosAutenticacion {
  constructor(readonly limites: LimitesIntentosAutenticacion) {}

  segundosPausa(
    estado: EstadoIntentosAutenticacion | null,
    ahora: Date,
  ): number {
    return estado?.pausaHasta
      ? Math.max(
          0,
          Math.ceil((estado.pausaHasta.getTime() - ahora.getTime()) / 1000),
        )
      : 0;
  }

  private vigente(
    estado: EstadoIntentosAutenticacion | null,
    ahora: Date,
  ): boolean {
    if (!estado) return false;
    if (estado.pausaHasta) return this.segundosPausa(estado, ahora) > 0;
    return (
      ahora.getTime() < estado.inicioVentana.getTime() + this.limites.ventanaMs
    );
  }

  requiereCaptcha(
    correo: EstadoIntentosAutenticacion | null,
    ip: EstadoIntentosAutenticacion | null,
    ahora: Date,
  ): boolean {
    return (
      (correo !== null &&
        this.vigente(correo, ahora) &&
        correo.fallos >= this.limites.captchaCorreo) ||
      (ip !== null &&
        this.vigente(ip, ahora) &&
        ip.fallos >= this.limites.captchaIp)
    );
  }

  registrarFallo(
    estado: EstadoIntentosAutenticacion | null,
    ahora: Date,
    tipo: 'CORREO' | 'IP',
  ): EstadoIntentosAutenticacion {
    if (estado && this.segundosPausa(estado, ahora) > 0) return estado;
    const vigente = estado && this.vigente(estado, ahora) ? estado : null;
    const fallos = (vigente?.fallos ?? 0) + 1;
    return {
      fallos,
      inicioVentana: vigente?.inicioVentana ?? ahora,
      pausaHasta:
        tipo === 'CORREO' && fallos >= this.limites.pausaCorreo
          ? new Date(ahora.getTime() + this.limites.pausaMs)
          : null,
    };
  }
}
