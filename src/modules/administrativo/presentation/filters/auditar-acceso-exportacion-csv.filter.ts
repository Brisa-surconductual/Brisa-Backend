import {
  ArgumentsHost,
  Catch,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { ExportacionCsvException } from '../../application/exceptions/exportacion-csv.exception';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { accionExportacionCohorte } from '../../domain/entities/exportacion-cohorte/exportacion-cohorte.entity';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { contextoAuditoria } from '../http/contexto-auditoria';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { cuerpoErrorDominio } from '../../../../shared/presentation/filters/excepciones-global.filter';
import { serializarExcepcionAdministrativo } from './contrato-excepciones';

@Catch(HttpException, ExcepcionDominio)
@Injectable()
export class AuditarAccesoExportacionCsvFilter extends BaseExceptionFilter {
  constructor(
    private readonly auditoria: AuditoriaService,
    adapterHost: HttpAdapterHost,
  ) {
    super(adapterHost.httpAdapter);
  }

  catch(
    exception: HttpException | ExcepcionDominio,
    host: ArgumentsHost,
  ): void {
    void this.registrarYResponder(exception, host);
  }

  private async registrarYResponder(
    exception: HttpException | ExcepcionDominio,
    host: ArgumentsHost,
  ) {
    const estado = estadoErrorHttp(exception);
    if (estado === 400 || estado === 401 || estado === 403) {
      const request = host
        .switchToHttp()
        .getRequest<AuthenticatedSessionRequest>();
      const id = request.params.id_cohorte;
      await this.auditoria.registrarIntento(
        contextoAuditoria(request),
        accionExportacionCohorte(
          typeof id === 'string' && isUUID(id) ? id : null,
        ),
        estado === 400 ? 'FALLIDA' : 'DENEGADA',
      );
    }

    const traducida =
      estado === 403
        ? new ExportacionCsvException('ACCESO_DENEGADO')
        : exception;
    if (traducida instanceof ExcepcionDominio) {
      super.catch(
        new HttpException(
          cuerpoErrorDominio(traducida, [serializarExcepcionAdministrativo]),
          estadoErrorHttp(traducida),
          { cause: traducida },
        ),
        host,
      );
      return;
    }
    super.catch(traducida, host);
  }
}
