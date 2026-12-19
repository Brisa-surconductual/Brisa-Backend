import { Injectable } from '@nestjs/common';
import { CaptchaPort } from '../../application/ports/captcha.port';
import { CaptchaNoDisponibleException } from '../../domain/exeption/control-intentos-autenticacion.exception';

/** Adaptador provisional hasta integrar el proveedor de verificación. */
@Injectable()
export class CaptchaNoDisponibleAdapter implements CaptchaPort {
  verificar(): Promise<boolean> {
    return Promise.reject(new CaptchaNoDisponibleException());
  }
}
