import { Injectable } from '@nestjs/common';
import { ParametrosSeguimientoRepository } from '../../domain/repositories/parametros-seguimiento.repository';
import { esTipoParametro } from '../../domain/value-objects/valor-parametro-seguimiento';

@Injectable()
export class ConsultarParametrosSeguimientoUseCase {
  constructor(private readonly parametros: ParametrosSeguimientoRepository) {}

  listar() {
    return this.parametros.listar();
  }

  obtener(tipo: string) {
    return esTipoParametro(tipo)
      ? this.parametros.obtener(tipo)
      : Promise.resolve(null);
  }
}
