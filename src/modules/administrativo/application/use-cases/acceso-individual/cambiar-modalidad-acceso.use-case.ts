import { Injectable } from '@nestjs/common';
import { AccionAdministrativa } from '../../../domain/enums/accion-administrativa.enum';
import { EstadoAccion } from '../../../domain/enums/estado-accion.enum';
import type { ModalidadAccesoIndividual } from '../../../domain/enums/modalidad-acceso-individual.enum';
import { ModoRegistroAuditoria } from '../../../domain/enums/modo-registro-auditoria.enum';
import { RecursoAuditado } from '../../../domain/enums/recurso-auditado.enum';
import { SeveridadAuditoria } from '../../../domain/enums/severidad-auditoria.enum';
import {
  ConfiguracionAccesoIndividualRepository,
  ID_CONFIGURACION_ACCESO_INDIVIDUAL,
} from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { ContextoAuditoria } from '../../../domain/results/contexto-auditoria';
import type { CambioModalidadAccesoDtoResponse } from '../../dto/acceso-individual/modalidad-acceso.dto-response';
import { BitacoraRepository } from '../../ports/auditoria.port';
import { AuditoriaService } from '../../services/auditoria.service';

/**
 * RF-04: el COORDINADOR_PSI cambia la modalidad. El cambio y su registro en la
 * bitácora (severidad ALTA) se confirman juntos. Si ya es la vigente no se
 * escribe nada, por eso no pasa por `auditoria.ejecutar`.
 */
@Injectable()
export class CambiarModalidadAccesoUseCase {
  constructor(
    private readonly configuracion: ConfiguracionAccesoIndividualRepository,
    private readonly transacciones: BitacoraRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  execute(
    ctx: ContextoAuditoria,
    modalidad: ModalidadAccesoIndividual,
  ): Promise<CambioModalidadAccesoDtoResponse> {
    return this.transacciones.enTransaccion(async (tx) => {
      const actual = await this.configuracion.obtener(tx, true);
      if (actual.modalidad === modalidad)
        return {
          modalidad,
          modalidad_anterior: actual.modalidad,
          cambio: false,
          fecha_actualizacion: actual.fecha_actualizacion.toISOString(),
        };

      const nueva = await this.configuracion.actualizar(
        tx,
        modalidad,
        ctx.idUsuario as string,
      );
      await this.auditoria.registrar(
        ctx,
        {
          accion: AccionAdministrativa.CAMBIO_MODALIDAD_ACCESO,
          recurso: RecursoAuditado.CONFIGURACION_ACCESO_INDIVIDUAL,
          idRecurso: ID_CONFIGURACION_ACCESO_INDIVIDUAL,
          severidad: SeveridadAuditoria.ALTA,
          estado: EstadoAccion.EXITOSA,
          detalle: {
            modalidad_anterior: actual.modalidad,
            modalidad_nueva: nueva.modalidad,
          },
        },
        { modo: ModoRegistroAuditoria.SINCRONO, tx },
      );
      return {
        modalidad: nueva.modalidad,
        modalidad_anterior: actual.modalidad,
        cambio: true,
        fecha_actualizacion: nueva.fecha_actualizacion.toISOString(),
      };
    });
  }
}
