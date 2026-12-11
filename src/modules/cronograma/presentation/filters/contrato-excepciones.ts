import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';

export function serializarExcepcionCronograma(
  exception: ExcepcionDominio,
): object | undefined {
  const { statusCode, error } = HTTP_POR_TIPO[exception.tipo];
  switch (exception.constructor.name) {
    case 'UnidadConNodosFueraDeRangoException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'UnidadConFlujoPublicadoException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'ContenidoUsadoEnFlujoException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'UnidadesSinFlujoPublicadoException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'NodosFueraDeUnidadException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'UnidadTemporalNoPerteneceACronogramaException':
      return { statusCode, message: exception.message };
    case 'UnidadAntesDeActivacionException':
    case 'UnidadesTemporalesNoContinuasException':
      return {
        statusCode,
        error,
        codigo: exception.codigo,
        message: exception.message,
      };
    case 'PausaAdministrativaException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    default:
      return undefined;
  }
}
