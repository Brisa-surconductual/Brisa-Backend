import { Injectable } from '@nestjs/common';
import { ParametroSeguimientoError } from '../../domain/exceptions/parametro-seguimiento.error';
import { ParametrosSeguimientoRepository } from '../../domain/repositories/parametros-seguimiento.repository';
import {
  esTipoParametro,
  ValorParametroSeguimiento,
} from '../../domain/value-objects/valor-parametro-seguimiento';

@Injectable()
export class ActualizarParametroSeguimientoUseCase {
  constructor(private readonly parametros: ParametrosSeguimientoRepository) {}

  execute(
    tipo: string,
    valorNuevo: unknown,
    valorAnteriorEsperado: unknown,
    idAdministrativo: string,
  ) {
    if (!esTipoParametro(tipo))
      throw new ParametroSeguimientoError('TIPO_UMBRAL_NO_EXISTE');

    return this.parametros.actualizar({
      tipo,
      valorNuevo: ValorParametroSeguimiento.crear(tipo, valorNuevo).valor,
      valorAnteriorEsperado,
      idAdministrativo,
    });
  }
}
