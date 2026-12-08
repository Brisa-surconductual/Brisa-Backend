import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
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
      throw new NotFoundException('Usuario no encontrado');
    }

    const actualizado =
      await this.usuarioRepository.actualizarConsentimientoYEstado(
        idUsuario,
        idConsentimiento,
      );
    if (!actualizado) {
      throw new BadRequestException(
        'El consentimiento seleccionado no es válido o ya no está vigente.',
      );
    }

    return ActualizacionConsentimientoDtoResponse.crearRespuesta();
  }
}
