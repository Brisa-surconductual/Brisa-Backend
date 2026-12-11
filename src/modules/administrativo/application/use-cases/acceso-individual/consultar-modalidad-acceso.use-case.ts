import { Injectable } from '@nestjs/common';
import { ConfiguracionAccesoIndividualRepository } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { ModalidadAccesoDtoResponse } from '../../dto/acceso-individual/modalidad-acceso.dto-response';
import { BitacoraRepository } from '../../ports/auditoria.port';

/** RF-04: modalidad de acceso individual vigente. */
@Injectable()
export class ConsultarModalidadAccesoUseCase {
  constructor(
    private readonly configuracion: ConfiguracionAccesoIndividualRepository,
    private readonly transacciones: BitacoraRepository,
  ) {}

  async execute(): Promise<ModalidadAccesoDtoResponse> {
    const actual = await this.transacciones.enTransaccion((tx) =>
      this.configuracion.obtener(tx, false),
    );
    return {
      modalidad: actual.modalidad,
      fecha_actualizacion: actual.fecha_actualizacion.toISOString(),
      actualizado_por: actual.correo_actualizador,
    };
  }
}
