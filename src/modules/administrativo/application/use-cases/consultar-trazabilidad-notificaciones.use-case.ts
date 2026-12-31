import { Injectable } from '@nestjs/common';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { RecursoAuditado } from '../../domain/enums/recurso-auditado.enum';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';
import {
  type PeriodoTrazabilidad,
  TrazabilidadNotificacionesPort,
} from '../ports/trazabilidad-notificaciones.port';
import { AuditoriaService } from '../services/auditoria.service';

/** RF-165: totales de envíos del periodo, en solo lectura y auditados. */
@Injectable()
export class ConsultarTrazabilidadNotificacionesUseCase {
  constructor(
    private readonly trazabilidad: TrazabilidadNotificacionesPort,
    private readonly auditoria: AuditoriaService,
  ) {}

  execute(ctx: ContextoAuditoria, periodo: PeriodoTrazabilidad) {
    const { fecha_inicio, fecha_fin } = periodo;
    return this.auditoria.ejecutar(
      ctx,
      {
        accion: AccionAdministrativa.ACCESO_MODULO,
        recurso: RecursoAuditado.TRAZABILIDAD_NOTIFICACIONES,
      },
      async () => ({
        periodo: { fecha_inicio, fecha_fin },
        ...(await this.trazabilidad.consultarTotales(periodo)),
      }),
    );
  }
}
