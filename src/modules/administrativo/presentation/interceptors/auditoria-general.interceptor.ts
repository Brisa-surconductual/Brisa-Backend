import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { type Observable, catchError, tap, throwError } from 'rxjs';
import { SIN_AUDITORIA_GENERAL } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { EstadoAccion } from '../../domain/enums/estado-accion.enum';
import { contextoAuditoria } from '../http/contexto-auditoria';
import { esMetodoDeEscritura } from '../http/recursos-de-participante';

/** Longitud de `bitacora_auditoria.recurso_afectado`. */
const LONGITUD_RECURSO = 100;

const ACCION_POR_METODO: Record<string, AccionAdministrativa> = {
  POST: AccionAdministrativa.REGISTRO,
  PUT: AccionAdministrativa.MODIFICACION,
  PATCH: AccionAdministrativa.MODIFICACION,
  DELETE: AccionAdministrativa.ELIMINACION,
};

type SolicitudAuditada = AuthenticatedSessionRequest;

/** Plantilla de la ruta (`/cronograma/cronogramas/:id_cronograma`), sin valores. */
function plantillaDe(request: SolicitudAuditada): string {
  const ruta = (request as unknown as { route?: { path?: unknown } }).route;
  return typeof ruta?.path === 'string' ? ruta.path : 'Ruta no identificada';
}

function estadoDelError(error: unknown): EstadoAccion {
  const status = estadoErrorHttp(error);
  return status === 401 || status === 403
    ? EstadoAccion.DENEGADA
    : EstadoAccion.FALLIDA;
}

/**
 * Auditoría general de escrituras (RF-123): toda petición POST, PUT, PATCH o
 * DELETE con sesión, de cualquier módulo, queda en la bitácora. Solo guarda
 * metadatos: la plantilla de la ruta y el id del recurso, nunca el cuerpo ni
 * la consulta. El registro es diferido y nunca bloquea ni cambia la respuesta.
 * Sin sesión (login, registro, recuperación) no se registra.
 */
@Injectable()
export class AuditoriaGeneralInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditoria: AuditoriaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<SolicitudAuditada>();
    const omitir = this.reflector.getAllAndOverride<boolean>(
      SIN_AUDITORIA_GENERAL,
      [context.getHandler(), context.getClass()],
    );
    if (
      omitir ||
      !esMetodoDeEscritura(request.method) ||
      !request.autenticacion
    )
      return next.handle();

    const registrar = (estado: EstadoAccion) => this.registrar(request, estado);
    return next.handle().pipe(
      tap(() => registrar(EstadoAccion.EXITOSA)),
      catchError((error: unknown) => {
        registrar(estadoDelError(error));
        return throwError(() => error);
      }),
    );
  }

  private registrar(request: SolicitudAuditada, estado: EstadoAccion) {
    const plantilla = plantillaDe(request);
    const parametros: Record<string, unknown> = request.params ?? {};
    const idRecurso =
      Object.values(parametros).find(
        (valor): valor is string => typeof valor === 'string' && isUUID(valor),
      ) ?? null;

    // Diferido y sin esperar. registrarDiferido no lanza; el catch evita que
    // un fallo inesperado quede como promesa rechazada sin manejar.
    this.auditoria
      .registrarDiferido(contextoAuditoria(request), {
        accion: ACCION_POR_METODO[request.method],
        recurso: plantilla.slice(0, LONGITUD_RECURSO),
        idRecurso,
        estado,
        detalle: { metodo: request.method, uri: plantilla },
      })
      .catch(() => undefined);
  }
}
