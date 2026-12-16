import { Injectable } from '@nestjs/common';
import { CierreNoEncontradoException } from '../../../domain/exceptions/cierre-no-encontrado.exception';
import {
  ProgresoRepository,
  type UltimoCierre,
} from '../../ports/progreso.repository';

/** RF-69, RF-70, RF-72 y RF-74: lo que ve el estudiante al cerrar su última unidad. */
@Injectable()
export class ConsultarUltimoCierreUseCase {
  constructor(private readonly repositorio: ProgresoRepository) {}

  async execute(idUsuario: string): Promise<UltimoCierre> {
    const cierre = await this.repositorio.ultimoCierre(idUsuario);
    if (!cierre) throw new CierreNoEncontradoException();
    return cierre;
  }
}
