import {
  validarLimitesRecuperacion,
  type IntentoRecuperacion,
} from './solicitud-recuperacion.policy';
import { LimiteNumeroIntentosRecuperacionException } from '../exeption/limite-numero-intentos-recuperacion.exeption';

describe('RF-07: ventanas de solicitudes de recuperación', () => {
  const ahora = new Date('2026-12-17T18:00:00Z');
  const ip = '192.0.2.1';
  const intento = (haceMs: number, direccionIp = ip): IntentoRecuperacion => ({
    fecha: new Date(ahora.getTime() - haceMs),
    direccionIp,
  });

  it('admite las primeras tres solicitudes por combinación de correo e IP', () => {
    expect(() =>
      validarLimitesRecuperacion([intento(1), intento(2)], ip, ahora),
    ).not.toThrow();
    expect(() =>
      validarLimitesRecuperacion(
        [intento(1), intento(2), intento(3)],
        ip,
        ahora,
      ),
    ).toThrow(LimiteNumeroIntentosRecuperacionException);
  });

  it('una IP diferente no consume la cuota horaria de esta combinación', () => {
    const otras = Array.from({ length: 3 }, () => intento(1, '192.0.2.2'));
    expect(() => validarLimitesRecuperacion(otras, ip, ahora)).not.toThrow();
  });

  it('cuenta 15 solicitudes por correo en 24 horas aunque cambie la IP', () => {
    const anteriores = Array.from({ length: 15 }, (_, i) =>
      intento(7_200_000, '192.0.2.' + i),
    );
    expect(() =>
      validarLimitesRecuperacion(anteriores.slice(0, 14), ip, ahora),
    ).not.toThrow();
    expect(() => validarLimitesRecuperacion(anteriores, ip, ahora)).toThrow(
      LimiteNumeroIntentosRecuperacionException,
    );
  });

  it('libera cuota exactamente al cumplirse una hora o 24 horas', () => {
    expect(() =>
      validarLimitesRecuperacion(
        [intento(3_600_000), intento(1), intento(2)],
        ip,
        ahora,
      ),
    ).not.toThrow();
    expect(() =>
      validarLimitesRecuperacion(
        Array.from({ length: 15 }, () => intento(86_400_000)),
        ip,
        ahora,
      ),
    ).not.toThrow();
  });
});
