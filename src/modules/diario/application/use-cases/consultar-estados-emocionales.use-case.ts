import { Injectable } from '@nestjs/common';
import { RegistroDiarioRepository } from '../../domain/repositories/registro-diario.repository';

@Injectable()
export class ConsultarEstadosEmocionalesUseCase {
  constructor(private readonly diario: RegistroDiarioRepository) {}

  execute(idUsuario: string) {
    return this.diario.catalogo(idUsuario);
  }
}
