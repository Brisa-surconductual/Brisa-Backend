import { Injectable } from '@nestjs/common';
import { RegistroDiarioRepository } from '../../domain/repositories/registro-diario.repository';
import type { NuevaEntradaDiario } from '../../domain/results/registro-diario';
import { RegistroDiarioException } from '../exceptions/registro-diario.exception';

type SolicitudEntradaDiario = Omit<
  NuevaEntradaDiario,
  'nivel_deseo_consumo' | 'deseo_no_seguro'
> & {
  nivel_deseo_consumo: unknown;
  deseo_no_seguro: unknown;
};

@Injectable()
export class RegistrarEntradaDiarioUseCase {
  constructor(private readonly diario: RegistroDiarioRepository) {}

  execute(
    idUsuario: string,
    {
      nivel_deseo_consumo: nivel,
      deseo_no_seguro: noSeguro = false,
      ...entrada
    }: SolicitudEntradaDiario,
  ) {
    if (noSeguro === true && (nivel === null || nivel === undefined)) {
      return this.diario.registrar(idUsuario, {
        ...entrada,
        nivel_deseo_consumo: null,
        deseo_no_seguro: true,
      });
    }
    if (
      noSeguro === false &&
      typeof nivel === 'number' &&
      Number.isInteger(nivel) &&
      nivel >= 1 &&
      nivel <= 5
    ) {
      return this.diario.registrar(idUsuario, {
        ...entrada,
        nivel_deseo_consumo: nivel,
        deseo_no_seguro: false,
      });
    }
    throw new RegistroDiarioException('DIARIO_DESEO_INVALIDO');
  }
}
