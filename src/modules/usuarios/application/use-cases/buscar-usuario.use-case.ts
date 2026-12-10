import { Injectable } from '@nestjs/common';
import { UsuarioRepository } from '../../domain/repositories/user.repository';

import {
  CohorteParticipantePort,
  cohorteEnCamelCase,
} from '../../../../shared/application/ports/cohorte-participante.port';

@Injectable()
export class BuscarUsuariosUseCase {
  constructor(
    private readonly usuarioRepository: UsuarioRepository,
    private readonly cohortes: CohorteParticipantePort,
  ) {}

  async execute(termino?: string) {
    const usuarios = await this.usuarioRepository.buscarPorTermino(
      termino || '',
    );

    const cohortes = await this.cohortes.porIdsUsuario(
      usuarios.map((usuario) => usuario.id_usuario),
    );

    return usuarios.map((usuario) => ({
      idUsuario: usuario.id_usuario,
      correoElectronico: usuario.correo,
      cohorte: cohorteEnCamelCase(cohortes.get(usuario.id_usuario)),
    }));
  }
}
