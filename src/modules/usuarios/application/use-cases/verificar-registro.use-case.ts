import { Injectable } from '@nestjs/common';
import { CorreoDuplicadoException } from '../../domain/exeption/correo-duplicado.exeption';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { VerificarRegistroDtoRequest } from '../dto/verificar-registro.dto-request';
import { PaseRegistroPort } from '../ports/pase-registro.port';
import { VerificacionCaptchaService } from '../services/verificacion-captcha.service';

/** RF-01, primer paso: captcha, correo disponible y pase de registro. */
@Injectable()
export class VerificarRegistroUseCase {
  constructor(
    private readonly captcha: VerificacionCaptchaService,
    private readonly usuarios: UsuarioRepository,
    private readonly pases: PaseRegistroPort,
  ) {}

  async execute(
    dto: VerificarRegistroDtoRequest,
    ip: string,
  ): Promise<{ paseRegistro: string }> {
    // El captcha va antes de cualquier consulta a datos almacenados.
    await this.captcha.exigir(dto.captchaToken, ip);
    if (await this.usuarios.buscarPorCorreo(dto.correoElectronico))
      throw new CorreoDuplicadoException();
    return { paseRegistro: this.pases.emitir(dto.correoElectronico) };
  }
}
