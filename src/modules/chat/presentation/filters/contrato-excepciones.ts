import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';
import { DomainException } from '../../domain/exceptions/domain.exception';

export function serializarExcepcionChat(
  exception: ExcepcionDominio,
): object | undefined {
  const { statusCode, error } = HTTP_POR_TIPO[exception.tipo];
  if (exception instanceof DomainException) {
    return {
      statusCode,
      error,
      ...(exception.codigo !== undefined && { codigo: exception.codigo }),
      message: exception.message,
      ...(exception.detalles !== undefined && { detalles: exception.detalles }),
    };
  }
  switch (exception.constructor.name) {
    case 'ContenidoNodoNoDisponibleException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'CursorSesionesInvalidoException':
      return { codigo: exception.codigo, mensaje: exception.message };
    case 'HistorialConversacionalInconsistenteException':
      return { codigo: exception.codigo, mensaje: exception.message };
    case 'RecursoConversacionalNoDisponibleException':
      return { codigo: exception.codigo };
    case 'ReglaConversacionalException':
      return exception.codigo === 'LIMITE_REPORTES'
        ? { codigo: exception.codigo }
        : { codigo: exception.codigo, mensaje: exception.message };
    case 'FalloOperacionChatException':
      return exception.codigo === 'LIMITE_REPORTES'
        ? { codigo: exception.codigo }
        : { codigo: exception.codigo, mensaje: exception.message };
    default:
      return undefined;
  }
}
