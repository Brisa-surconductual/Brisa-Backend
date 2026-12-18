import { LimiteNumeroIntentosRecuperacionException } from '../exeption/limite-numero-intentos-recuperacion.exeption';

export const LIMITES_SOLICITUD_RECUPERACION = {
  porHoraCorreoIp: 3,
  porDiaCorreo: 15,
  horaMs: 60 * 60 * 1000,
  diaMs: 24 * 60 * 60 * 1000,
} as const;

export interface IntentoRecuperacion {
  fecha: Date;
  direccionIp: string;
}

export function validarLimitesRecuperacion(
  intentos: readonly IntentoRecuperacion[],
  direccionIp: string,
  ahora: Date,
): void {
  const { porHoraCorreoIp, porDiaCorreo, horaMs, diaMs } =
    LIMITES_SOLICITUD_RECUPERACION;
  // Ventanas móviles (inicio exclusivo): al cumplirse el plazo se libera cuota.
  const diarios = intentos.filter(
    ({ fecha }) => fecha.getTime() > ahora.getTime() - diaMs,
  );
  const horarios = diarios.filter(
    ({ fecha, direccionIp: ip }) =>
      ip === direccionIp && fecha.getTime() > ahora.getTime() - horaMs,
  );
  if (diarios.length >= porDiaCorreo || horarios.length >= porHoraCorreoIp) {
    throw new LimiteNumeroIntentosRecuperacionException();
  }
}
