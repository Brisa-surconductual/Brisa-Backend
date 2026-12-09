import { DatosDiarioSeguimientoNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import { Injectable } from '@nestjs/common';
import { DatosDiarioSeguimientoPort } from '../../application/ports/datos-diario-seguimiento.port';
import {
  CODIGO_MODULO_SEGUIMIENTO,
  ConsultarDatosDiarioSeguimientoUseCase,
} from '../../application/use-cases/consultar-datos-diario-seguimiento.use-case';
import { DatosDiarioSeguimientoRepository } from '../../domain/repositories/datos-diario-seguimiento.repository';
import type {
  DatosDiarioSeguimiento,
  SolicitudDatosDiarioSeguimiento,
} from '../../domain/results/datos-diario-seguimiento';

/**
 * Adaptador en proceso para M-05. La identidad del solicitante es la del módulo
 * SEGUIM registrado; si está inactivo, la solicitud se deniega y se audita.
 */
@Injectable()
export class DatosDiarioSeguimientoInternoAdapter implements DatosDiarioSeguimientoPort {
  constructor(
    private readonly datos: DatosDiarioSeguimientoRepository,
    private readonly consultarDatos: ConsultarDatosDiarioSeguimientoUseCase,
  ) {}

  async consultar(
    solicitud: SolicitudDatosDiarioSeguimiento,
  ): Promise<DatosDiarioSeguimiento> {
    let idModulo: string | null;
    try {
      idModulo = await this.datos.buscarModuloActivo(CODIGO_MODULO_SEGUIMIENTO);
    } catch (error) {
      throw new DatosDiarioSeguimientoNoDisponibleException(error);
    }
    return this.consultarDatos.execute(
      { id: idModulo, codigo: CODIGO_MODULO_SEGUIMIENTO },
      solicitud,
    );
  }
}
