import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { STATUS_CODES } from 'node:http';
import type { Response } from 'express';
import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { estadoErrorHttp } from '../../../../shared/presentation/filters/estado-error-http';
import { cuerpoErrorDominio } from '../../../../shared/presentation/filters/excepciones-global.filter';
import { CsrfTokenInvalidoException } from '../../../usuarios/domain/exeption/csrf-token-invalido.exception';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { VENTANA_REPORTES_CLIENTE_SEGUNDOS } from '../../application/errores-conversacionales';
import { UnidadNoIniciadaException } from '../../domain/exceptions/unidad.exceptions';
import { RespuestaUsuarioInvalida } from '../../domain/exceptions/respuesta.exceptions';
import { RegistroErroresConversacionalesRepository } from '../../domain/repositories/registro-errores-conversacionales.repository';
import { obtenerIdPeticionChat } from '../http/id-peticion-chat';
import {
  esCodigoConversacional,
  mensajeErrorConversacional,
} from './catalogo-errores-conversacionales';
import { serializarExcepcionChat } from './contrato-excepciones';

type Contrato =
  | 'iniciar'
  | 'respuestas'
  | 'nodo-actual'
  | 'historial'
  | 'errores-cliente'
  | 'sos'
  | 'trazabilidad';

const CAMPOS_RESPUESTA = new Set([
  'valor',
  'id_interaccion',
  'id_nodo',
  'secuencia',
  'tipo_entrada',
  'timestamp_interaccion',
  'estado_conectividad',
  'recursos_no_presentados',
]);

function contratoConversacional(
  solicitud: AuthenticatedSessionRequest,
): Contrato | null {
  const ruta = solicitud.path.replace(/\/$/u, '').toLowerCase();
  if (solicitud.method === 'POST') {
    if (ruta === '/chat/errores-cliente') return 'errores-cliente';
    if (ruta === '/chat/sesiones/iniciar') return 'iniciar';
    if (/^\/chat\/sesiones\/[^/]+\/respuestas$/u.test(ruta))
      return 'respuestas';
    // RF-43: protocolo SOS del estudiante.
    if (
      ruta === '/chat/sos/activar' ||
      /^\/chat\/sos\/[^/]+\/finalizar$/u.test(ruta)
    )
      return 'sos';
  }
  if (solicitud.method === 'GET' || solicitud.method === 'HEAD') {
    if (/^\/chat\/sesiones\/[^/]+\/nodo-actual$/u.test(ruta))
      return 'nodo-actual';
    if (/^\/chat\/sesiones\/[^/]+\/historial$/u.test(ruta)) return 'historial';
    if (/^\/chat\/admin\/sesiones\/[^/]+\/trazabilidad$/u.test(ruta))
      return 'trazabilidad';
    if (/^\/chat\/admin\/participantes\/[^/]+\/sesiones$/u.test(ruta))
      return 'trazabilidad';
  }
  return null;
}

function uuid(valor: unknown): string | null {
  return typeof valor === 'string' && isUUID(valor) ? valor : null;
}

@Catch()
export class ErrorConversacionalFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorConversacionalFilter.name);

  constructor(
    private readonly registro: RegistroErroresConversacionalesRepository,
    private readonly adaptador: HttpAdapterHost,
  ) {}

  async catch(error: unknown, host: ArgumentsHost): Promise<void> {
    if (host.getType() !== 'http') throw error;
    const solicitud = host
      .switchToHttp()
      .getRequest<AuthenticatedSessionRequest>();
    const contrato = contratoConversacional(solicitud);
    if (contrato === null) {
      new BaseExceptionFilter(this.adaptador.httpAdapter).catch(error, host);
      return;
    }

    const respuesta = host.switchToHttp().getResponse<Response>();
    const xRequestId = obtenerIdPeticionChat(solicitud, respuesta);
    const detalle = this.clasificar(error, contrato);
    // Los rechazos de la propia telemetría no pueden consumir almacenamiento de reportes.
    if (contrato !== 'errores-cliente' || detalle.statusCode >= 500) {
      try {
        await this.registro.registrarBackend({
          xRequestId,
          codigo: detalle.codigo ?? `HTTP_${detalle.statusCode}`,
          statusHttp: detalle.statusCode,
          idUsuario: uuid(solicitud.autenticacion?.usuario.id_usuario),
          idSesion: uuid(
            solicitud.params?.id_sesion ?? solicitud.params?.idSesion,
          ),
        });
      } catch {
        this.logger.warn({
          mensaje: 'No se pudo registrar el error conversacional.',
          xRequestId,
          codigo: detalle.codigo,
          statusCode: detalle.statusCode,
        });
      }
    }

    if (respuesta.headersSent) return;
    if (
      contrato === 'sos' ||
      detalle.codigo === 'TIEMPO_AGOTADO' ||
      detalle.codigo === 'INTERVENCION_FINALIZADA'
    )
      respuesta.setHeader('Cache-Control', 'no-store');
    if (detalle.codigo === 'LIMITE_REPORTES')
      respuesta.setHeader(
        'Retry-After',
        String(VENTANA_REPORTES_CLIENTE_SEGUNDOS),
      );
    respuesta.status(detalle.statusCode).json(detalle);
  }

  private clasificar(error: unknown, contrato: Contrato) {
    const status = estadoErrorHttp(error);
    const statusCode = status >= 400 && status <= 599 ? status : 500;
    const cuerpo =
      error instanceof ExcepcionDominio
        ? cuerpoErrorDominio(error, [serializarExcepcionChat])
        : error instanceof HttpException
          ? error.getResponse()
          : null;
    const datos =
      typeof cuerpo === 'object' && cuerpo !== null
        ? (cuerpo as {
            codigo?: unknown;
            campo?: unknown;
            message?: unknown;
            detalles?: unknown;
          })
        : {};
    let codigo = esCodigoConversacional(datos.codigo) ? datos.codigo : null;
    if (error instanceof CsrfTokenInvalidoException) codigo = 'CSRF_INVALIDO';
    else if (
      codigo === null &&
      statusCode === 403 &&
      contrato === 'trazabilidad'
    )
      codigo = 'NO_AUTORIZADO';
    else if (
      codigo === null &&
      statusCode === 401 &&
      contrato === 'trazabilidad'
    )
      codigo = 'NO_AUTENTICADO';
    else if (codigo === null && statusCode === 401 && contrato === 'respuestas')
      codigo = 'NO_AUTENTICADO';
    else if (
      codigo === null &&
      statusCode === 400 &&
      (contrato === 'historial' ||
        contrato === 'errores-cliente' ||
        contrato === 'sos' ||
        contrato === 'trazabilidad')
    )
      codigo = 'PARAMETRO_INVALIDO';
    else if (
      codigo === null &&
      statusCode === 500 &&
      (contrato === 'historial' ||
        contrato === 'nodo-actual' ||
        contrato === 'respuestas')
    )
      codigo = 'CONTENIDO_NO_DISPONIBLE';

    if (
      contrato === 'sos' ||
      (contrato === 'respuestas' &&
        (codigo === 'TIEMPO_AGOTADO' || codigo === 'INTERVENCION_FINALIZADA'))
    ) {
      return {
        statusCode,
        error: STATUS_CODES[statusCode] ?? 'Error',
        codigo:
          codigo ??
          (statusCode === 401 ? 'NO_AUTENTICADO' : `HTTP_${statusCode}`),
        message:
          typeof datos.message === 'string'
            ? datos.message
            : mensajeErrorConversacional(statusCode, codigo, false),
        detalles: datos.detalles ?? {},
      };
    }

    const campo =
      error instanceof RespuestaUsuarioInvalida ? error.campo : datos.campo;
    return {
      statusCode,
      codigo,
      mensaje: mensajeErrorConversacional(
        statusCode,
        codigo,
        contrato === 'iniciar',
      ),
      ...(contrato === 'respuestas' &&
        typeof campo === 'string' &&
        CAMPOS_RESPUESTA.has(campo) && { campo }),
      // La fecha de apertura no es un detalle interno: el estudiante la ve.
      ...(error instanceof UnidadNoIniciadaException && {
        detalles: error.detalles,
      }),
    };
  }
}
