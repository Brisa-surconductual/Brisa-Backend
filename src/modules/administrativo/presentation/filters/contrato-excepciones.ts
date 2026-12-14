import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { HTTP_POR_TIPO } from '../../../../shared/presentation/filters/estado-error-http';
import { MENSAJE_SOLO_GLOBAL_NOTIFICACIONES } from '../../application/exceptions/configuracion.exception';
const MENSAJES_CohorteException = {
  ERROR_CONSULTA_COHORTE:
    'No fue posible consultar las cohortes en este momento.',
  NOMBRE_COHORTE_DUPLICADO: 'Ya existe una cohorte vigente con ese nombre.',
  COHORTE_SIN_CAMBIOS: 'Envía al menos un campo para actualizar la cohorte.',
  COHORTE_NO_ENCONTRADA: 'La cohorte seleccionada no existe.',
  NOMBRE_COHORTE_INVALIDO: 'El nombre de la cohorte no puede estar vacío.',
  FECHAS_COHORTE_INVALIDAS:
    'La fecha de finalización del programa no puede ser anterior a la fecha de inicio.',
  CRONOGRAMA_NO_ENCONTRADO:
    'El cronograma psicoeducativo seleccionado no existe.',
  CRONOGRAMA_NO_ACTIVO:
    'La cohorte debe asociarse a un cronograma psicoeducativo activo.',
  CRONOGRAMA_BASE_NO_ASIGNABLE:
    'El cronograma base no se puede asignar a una cohorte.',
  CRONOGRAMA_YA_ASIGNADO_A_COHORTE:
    'El cronograma psicoeducativo seleccionado ya pertenece a otra cohorte.',
  FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA:
    'Las fechas del programa no coinciden con la duración del cronograma seleccionado.',
  FECHA_INICIO_COHORTE_NO_EDITABLE:
    'La fecha de inicio solo se puede cambiar antes de que empiece el programa.',
  TRANSICION_COHORTE_INVALIDA:
    'La cohorte ya no está en un estado que permita esta acción.',
  PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA:
    'No se puede activar la cohorte porque uno o más participantes pertenecen a otra cohorte activa.',
  ROL_INVALIDO: 'No tiene permisos para gestionar cohortes.',
  ERROR_PERSISTENCIA_COHORTE:
    'No fue posible guardar la cohorte en este momento.',
};

const MENSAJES_ConfiguracionException = {
  CONFIGURACION_SOLO_GLOBAL: MENSAJE_SOLO_GLOBAL_NOTIFICACIONES,
  CONFIGURACION_MODIFICADA:
    'El valor cambió desde que lo consultó. Recargue y vuelva a intentarlo.',
  TIPO_UMBRAL_INEXISTENTE: 'El tipo de umbral seleccionado no existe.',
  TIPO_PARAMETRO_INEXISTENTE:
    'El parámetro de notificación seleccionado no existe.',
  M05_NO_DISPONIBLE:
    'El módulo de seguimiento no se encuentra disponible en este momento.',
  M07_NO_DISPONIBLE:
    'El módulo de notificaciones no se encuentra disponible en este momento.',
  ERROR_GUARDAR_UMBRAL:
    'No fue posible guardar la configuración del umbral en este momento. Intente nuevamente más tarde.',
  ERROR_GUARDAR_PARAMETRO:
    'No fue posible guardar la configuración del parámetro en este momento. La configuración anterior se mantiene vigente. Intente nuevamente más tarde.',
};

const MENSAJES_ConsultaFiltradaException = {
  RANGO_FECHAS_INVALIDO:
    'El rango de fechas seleccionado no es válido. Verifique que la fecha de inicio sea anterior a la fecha de fin.',
  FILTRO_MODALIDAD_INVALIDO:
    'La modalidad terapéutica seleccionada no es válida.',
  VISTA_OBJETIVO_INVALIDA: 'La vista objetivo seleccionada no es válida.',
  UNIDAD_TEMPORAL_NO_ENCONTRADA:
    'La unidad temporal seleccionada no existe en el cronograma del programa.',
  COHORTES_INSUFICIENTES:
    'Debe seleccionar al menos dos cohortes para poder realizar una comparación de indicadores.',
  LIMITE_COHORTES_EXCEDIDO: 'Puede comparar un máximo de cinco cohortes.',
  COHORTES_INVALIDAS: 'Los identificadores de las cohortes no son válidos.',
  COHORTE_NO_ENCONTRADA: 'Una de las cohortes seleccionadas no existe.',
  INDICADORES_INVALIDOS: 'Seleccione indicadores de progreso o adherencia.',
  COHORTES_SIN_INDICADORES:
    'Las cohortes seleccionadas aún no tienen indicadores calculados.',
  ERROR_CONSULTA_FILTRADA:
    'No fue posible aplicar el filtro seleccionado en este momento. Intente nuevamente más tarde.',
};

const MENSAJES_ExportacionCsvException = {
  ACCESO_DENEGADO:
    'Acceso denegado. No cuenta con los privilegios necesarios para exportar datos del módulo administrativo.',
  COHORTE_NO_ACTIVA:
    'No se puede exportar. La cohorte seleccionada no está activa o no existe en el sistema.',
  SIN_INDICADORES_CONSOLIDADOS:
    'La cohorte activa no contiene datos de indicadores para exportar. Por favor, espere a que el sistema procese los datos.',
  ERROR_GENERACION_CSV:
    'Ocurrió un error al generar el archivo CSV. Por favor, intente nuevamente o contacte a soporte.',
};

const MENSAJES_ExportacionIndividualException = {
  PARTICIPANTE_NO_ENCONTRADO:
    'El participante solicitado no existe en el sistema.',
  INCONSISTENCIA_PARTICIPANTE:
    'No fue posible mostrar la información solicitada.',
  SIN_INDICADORES:
    'El participante aún no tiene indicadores calculados para exportar.',
  M05_NO_DISPONIBLE:
    'El módulo de seguimiento no se encuentra disponible en este momento.',
  EXPORTACION_ABORTADA:
    'Ocurrió un error al procesar la exportación. La acción ha sido abortada por seguridad.',
};

const MENSAJES_GestionAlertaException = {
  ALERTA_NO_ENCONTRADA: 'La alerta especificada no existe en el sistema.',
  ALERTA_YA_ATENDIDA:
    'La alerta ya se encuentra registrada como atendida y no puede ser modificada.',
  ALERTA_NO_ACTIVA:
    'La alerta no se encuentra activa y no puede marcarse como atendida.',
  MOTIVO_INVALIDO:
    'El motivo es obligatorio y debe tener entre 10 y 500 caracteres.',
  COHORTE_NO_ENCONTRADA: 'La cohorte solicitada no existe en el sistema.',
  M05_NO_DISPONIBLE:
    'El módulo de seguimiento no se encuentra disponible en este momento.',
  ERROR_TRANSACCION:
    'No fue posible registrar la acción. La alerta conserva su estado.',
};

const MENSAJES_GestionContenidoException = {
  MENSAJE_INCOMPLETO:
    'El contenido del mensaje está incompleto o el tipo de mensaje no es válido.',
  MENSAJE_NO_ENCONTRADO: 'El mensaje de notificación especificado no existe.',
  TERMINOS_RESTRINGIDOS:
    'El mensaje no puede activarse porque su contenido contiene términos restringidos.',
  LISTA_TERMINOS_INVALIDA:
    'La lista de términos restringidos propuesta no es válida.',
  LISTA_TERMINOS_NO_CONFIGURADA:
    'No existe una lista de términos restringidos configurada.',
  CONTENIDO_NO_PERMITIDO:
    'El contenido del mensaje no cumple con los lineamientos definidos.',
  MOMENTO_INVALIDO:
    'Uno o más momentos de entrega seleccionados no son válidos.',
  MENSAJE_ACTIVO_SIN_MOMENTO:
    'Un mensaje activo debe tener al menos un momento de entrega válido asociado.',
  ERROR_GUARDAR_MENSAJE: 'No fue posible guardar el mensaje de notificación.',
  ERROR_GUARDAR_TERMINOS:
    'No fue posible actualizar la lista de términos restringidos.',
  CAPITULO_INCOMPLETO: 'El contenido obligatorio del capítulo está incompleto.',
  CAPITULO_NO_ENCONTRADO: 'El capítulo narrativo especificado no existe.',
  CAPITULO_EN_USO:
    'No es posible modificar un capítulo que ya ha sido completado por usuarios del programa.',
  ORDEN_CAPITULO_DUPLICADO:
    'Ya existe un capítulo con ese orden dentro de la fase seleccionada.',
  ARQUITECTURA_NARRATIVA_INVALIDA:
    'La configuración propuesta no respeta la arquitectura narrativa lineal del módulo.',
  CAPITULO_SIN_UNIDAD_TEMPORAL:
    'El capítulo no tiene unidad temporal asociada.',
  LOGRO_INCOMPLETO: 'La información del logro narrativo está incompleta.',
  LOGRO_NO_ENCONTRADO: 'El logro narrativo especificado no existe.',
  REFERENCIA_NARRATIVA_INVALIDA:
    'El capítulo o la fase asociada al logro narrativo no es válida.',
  RECURSO_VISUAL_INVALIDO:
    'El recurso visual asociado al logro narrativo no es válido.',
  REGLA_NIVEL_INCOMPLETA:
    'La regla de correspondencia de nivel contiene información incompleta.',
  PARAMETRO_INVALIDO: 'Los parámetros de la operación no son válidos.',
  MODULO_NOTIFICACIONES_NO_DISPONIBLE:
    'La gestión de mensajes de notificación no está disponible.',
  MODULO_NARRATIVO_NO_DISPONIBLE:
    'La gestión de contenido narrativo no está disponible.',
};

const MENSAJES_ListadoIndicadoresException = {
  PARAMETRO_INVALIDO: 'Los parámetros de la consulta no son válidos.',
  COHORTE_NO_ENCONTRADA: 'La cohorte solicitada no existe en el sistema.',
  M05_NO_DISPONIBLE:
    'El módulo de seguimiento no se encuentra disponible en este momento.',
  ERROR_LISTADO_INDICADORES:
    'No fue posible cargar el listado de participantes en este momento. Intente nuevamente más tarde.',
};

const MENSAJES_ParticipanteCohorteException = {
  COHORTE_NO_ACTIVA:
    'Solo se pueden asignar participantes a una cohorte activa.',
  PARTICIPANTE_NO_ENCONTRADO: 'El participante seleccionado no existe.',
  PARTICIPANTE_NO_ASIGNADO:
    'El participante no tiene una asignación vigente en esta cohorte.',
  PARTICIPANTE_YA_ASIGNADO:
    'El participante ya se encuentra asignado a esta cohorte.',
  PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA:
    'El participante ya pertenece a otra cohorte activa.',
  PARTICIPANTE_NO_CUMPLE_REQUISITOS:
    'El participante no cumple los requisitos para quedar activo.',
  CRONOGRAMA_BASE_NO_DISPONIBLE:
    'No hay un cronograma base activo al que devolver al participante.',
  ERROR_PERSISTENCIA_PARTICIPANTES:
    'No fue posible completar la operación de participantes de la cohorte.',
};

const MENSAJES_PermisoIndividualException = {
  PARAMETRO_INVALIDO: 'Los parámetros de la operación no son válidos.',
  PARTICIPANTE_NO_ENCONTRADO: 'El participante seleccionado no existe.',
  PERMISO_NO_ENCONTRADO: 'El permiso solicitado no existe.',
  PERMISO_YA_VIGENTE: 'Ya existe un permiso vigente con ese alcance.',
  PERMISO_YA_REVOCADO: 'El permiso ya fue revocado.',
  AUTOCONCESION_NO_PERMITIDA: 'No puede concederse permisos a sí mismo.',
  ROL_INVALIDO_PARA_OPERACION:
    'El usuario indicado no tiene un rol válido para esta operación.',
  VIGENCIA_INVALIDA:
    'La fecha de fin de vigencia debe ser posterior al momento actual.',
  ERROR_PERSISTENCIA_PERMISOS:
    'No fue posible completar la operación sobre el permiso individual.',
};

const MENSAJES_SeguimientoIndividualException = {
  PARTICIPANTE_NO_ENCONTRADO: 'El participante seleccionado no existe.',
  INCONSISTENCIA_PARTICIPANTE:
    'No fue posible mostrar la información solicitada.',
  M05_NO_DISPONIBLE:
    'El módulo de seguimiento no se encuentra disponible en este momento.',
  M06_NO_DISPONIBLE:
    'El módulo de gamificación no se encuentra disponible en este momento.',
  M07_NO_DISPONIBLE:
    'El módulo de notificaciones no se encuentra disponible en este momento.',
  ERROR_CONSULTA_SEGUIMIENTO:
    'No fue posible consultar el seguimiento individual del participante.',
  ERROR_CONSULTA_NARRATIVA:
    'No fue posible cargar la progresión narrativa individual del participante.',
  ERROR_CONSULTA_NOTIFICACIONES:
    'No fue posible cargar el historial de interacción con notificaciones del participante.',
};

export function serializarExcepcionAdministrativo(
  exception: ExcepcionDominio,
): object | undefined {
  const { statusCode } = HTTP_POR_TIPO[exception.tipo];
  switch (exception.constructor.name) {
    case 'CohorteActivaAmbiguaException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'CohorteActivaCambioException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'CohorteActivaNoEncontradaException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'ConstruccionSerieTemporalException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'ConsultaDashboardException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'ConsultaDiarioInvalidaException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'ConsultaVistaAgregadaException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'FuentesDashboardNoDisponiblesException':
      return {
        statusCode,
        codigo: exception.codigo,
        ...(exception.detalles as object),
      };
    case 'RegistroAuditoriaException':
      return {
        statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'SeguimientoNoDisponibleException':
      return {
        statusCode,
        estado: 'NO_DISPONIBLE',
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'VistaAgregadaNoDisponibleException':
      return { ...(exception.detalles as object) };
    case 'CohorteException':
      return {
        statusCode: statusCode,
        codigo: exception.codigo,
        mensaje:
          (exception as ExcepcionDominio & { mensajePersonalizado?: string })
            .mensajePersonalizado ??
          MENSAJES_CohorteException[
            exception.codigo as keyof typeof MENSAJES_CohorteException
          ],
        ...(exception.detalles !== undefined && {
          detalles: exception.detalles,
        }),
      };
    case 'ConfiguracionException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          (exception as ExcepcionDominio & { mensajePersonalizado?: string })
            .mensajePersonalizado ??
          MENSAJES_ConfiguracionException[
            exception.codigo as keyof typeof MENSAJES_ConfiguracionException
          ] ??
          exception.message,
      };
    case 'ConsultaFiltradaException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_ConsultaFiltradaException[
            exception.codigo as keyof typeof MENSAJES_ConsultaFiltradaException
          ],
      };
    case 'ExportacionCsvException':
      return {
        statusCode: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_ExportacionCsvException[
            exception.codigo as keyof typeof MENSAJES_ExportacionCsvException
          ],
      };
    case 'ExportacionIndividualException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_ExportacionIndividualException[
            exception.codigo as keyof typeof MENSAJES_ExportacionIndividualException
          ],
      };
    case 'GestionAlertaException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_GestionAlertaException[
            exception.codigo as keyof typeof MENSAJES_GestionAlertaException
          ],
      };
    case 'GestionContenidoException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_GestionContenidoException[
            exception.codigo as keyof typeof MENSAJES_GestionContenidoException
          ],
        ...(exception.codigo === 'TERMINOS_RESTRINGIDOS' && {
          terminos_detectados: exception.detalles,
        }),
      };
    case 'ListadoIndicadoresException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          (exception as ExcepcionDominio & { mensajePersonalizado?: string })
            .mensajePersonalizado ??
          MENSAJES_ListadoIndicadoresException[
            exception.codigo as keyof typeof MENSAJES_ListadoIndicadoresException
          ],
      };
    case 'ParticipanteCohorteException':
      return {
        statusCode: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_ParticipanteCohorteException[
            exception.codigo as keyof typeof MENSAJES_ParticipanteCohorteException
          ],
        ...(exception.detalles !== undefined && {
          detalles: exception.detalles,
        }),
      };
    case 'PermisoIndividualException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_PermisoIndividualException[
            exception.codigo as keyof typeof MENSAJES_PermisoIndividualException
          ],
      };
    case 'SeguimientoIndividualException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje:
          MENSAJES_SeguimientoIndividualException[
            exception.codigo as keyof typeof MENSAJES_SeguimientoIndividualException
          ],
      };
    case 'PersistenciaConsultaDiarioException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    case 'ConsultaDiarioAdministrativoException':
      return {
        status: statusCode,
        codigo: exception.codigo,
        mensaje: exception.message,
      };
    default:
      return undefined;
  }
}
