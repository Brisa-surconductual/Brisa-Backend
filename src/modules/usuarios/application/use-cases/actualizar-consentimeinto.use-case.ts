import { ReglaOperacionUsuarioException } from '../exceptions/errores-operacion-usuarios';
import { Injectable } from '@nestjs/common';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { ActualizacionConsentimientoDtoResponse } from '../dto/actualizar-consentimiento.dto-response';

@Injectable()
export class ActualizarConsentimientoUseCase {
  constructor(private readonly usuarioRepository: UsuarioRepository) {}

  async execute(
    idUsuario: string,
    idConsentimiento: string,
  ): Promise<ActualizacionConsentimientoDtoResponse> {
    const usuario = await this.usuarioRepository.buscarPorId(idUsuario);
    if (!usuario) {
      throw new ReglaOperacionUsuarioException(
        'NO_ENCONTRADO',
        'Usuario no encontrado',
        'USUARIO_NO_ENCONTRADO',
      );
    }

    const actualizado =
      await this.usuarioRepository.actualizarConsentimientoYEstado(
        idUsuario,
        idConsentimiento,
      );
    if (!actualizado) {
      throw new ReglaOperacionUsuarioException(
        'SOLICITUD_INVALIDA',
        'El consentimiento seleccionado no es válido o ya no está vigente.',
        'DOCUMENTO_CONSENTIMIENTO_INVALIDO',
      );
    }

    return ActualizacionConsentimientoDtoResponse.crearRespuesta();
  }
}
