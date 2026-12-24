import { Injectable, Logger } from '@nestjs/common';
import {
  type ActorAuditoria,
  AuditoriaAdministrativaPort,
  type DetalleAuditoria,
} from '../../../../shared/application/ports/auditoria-administrativa.port';
import { RecursoNarrativoAjenoException } from '../exceptions/recurso-narrativo-ajeno.exception';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** RF-118: único punto que deniega un acceso ajeno de M-06 y lo deja registrado. */
@Injectable()
export class RegistrarAccesoAjenoService {
  private readonly logger = new Logger(RegistrarAccesoAjenoService.name);

  constructor(private readonly auditoria: AuditoriaAdministrativaPort) {}

  async denegar(
    actor: ActorAuditoria,
    idRecurso: string | null,
    uri: string,
  ): Promise<never> {
    await this.auditar(actor, idRecurso, {
      motivo: 'RECURSO_NARRATIVO_AJENO',
      uri,
    });
    throw new RecursoNarrativoAjenoException();
  }

  /** Deja el intento en la bitácora sin decidir cómo se rechaza. */
  async auditar(
    actor: ActorAuditoria,
    idRecurso: string | null,
    detalle: DetalleAuditoria,
  ): Promise<void> {
    try {
      await this.auditoria.registrar({
        actor,
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        recursoAfectado: 'GAMIFICACION',
        idRecurso: idRecurso && UUID.test(idRecurso) ? idRecurso : null,
        // No se busca al dueño: exigiría consultar sin filtro por usuario.
        idParticipante: null,
        estado: 'DENEGADA',
        severidad: 'ALTA',
        detalle: { modulo: 'M-06', ...detalle },
      });
    } catch (error: unknown) {
      // El rechazo no depende de la bitácora: se niega igual y queda en el log.
      this.logger.error(
        'No se pudo registrar el intento de acceso ajeno en M-06.',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
