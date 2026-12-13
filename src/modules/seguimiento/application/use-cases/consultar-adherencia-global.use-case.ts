import { Injectable } from '@nestjs/common';
import { AdherenciaRepository } from '../ports/adherencia.repository';

@Injectable()
export class ConsultarAdherenciaGlobalUseCase {
  constructor(private readonly repositorio: AdherenciaRepository) {}

  execute(idUsuario: string, idUnidad: string) {
    return this.repositorio.obtenerGlobal(idUsuario, idUnidad);
  }
}
