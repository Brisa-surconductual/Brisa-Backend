import { HttpException } from '@nestjs/common';
import { PausaAdministrativaException } from '../../../modules/cronograma/application/exceptions/pausa-administrativa.exception';
import { RespuestaUsuarioInvalida } from '../../../modules/chat/domain/exceptions/respuesta.exceptions';
import { CohorteActivaAmbiguaException } from '../../../modules/administrativo/application/exceptions/cohorte-activa-ambigua.exception';
import { CohorteActivaCambioException } from '../../../modules/administrativo/application/exceptions/cohorte-activa-cambio.exception';
import { CohorteActivaNoEncontradaException } from '../../../modules/administrativo/application/exceptions/cohorte-activa-no-encontrada.exception';
import { CohorteException } from '../../../modules/administrativo/application/exceptions/cohorte.exception';
import { ConstruccionSerieTemporalException } from '../../../modules/administrativo/application/exceptions/construccion-serie-temporal.exception';
import { ConsultaDashboardException } from '../../../modules/administrativo/application/exceptions/consulta-dashboard.exception';
import { ConsultaDiarioInvalidaException } from '../../../modules/administrativo/application/exceptions/consulta-diario-invalida.exception';
import { ConsultaFiltradaException } from '../../../modules/administrativo/application/exceptions/consulta-filtrada.exception';
import { ConsultaVistaAgregadaException } from '../../../modules/administrativo/application/exceptions/consulta-vista-agregada.exception';
import { CursorBitacoraInvalidoException } from '../../../modules/administrativo/application/exceptions/cursor-bitacora-invalido.exception';
import { ExportacionCsvException } from '../../../modules/administrativo/application/exceptions/exportacion-csv.exception';
import { ExportacionIndividualException } from '../../../modules/administrativo/application/exceptions/exportacion-individual.exception';
import { FuentesDashboardNoDisponiblesException } from '../../../modules/administrativo/application/exceptions/fuentes-dashboard-no-disponibles.exception';
import { GestionAlertaException } from '../../../modules/administrativo/application/exceptions/gestion-alerta.exception';
import { GestionContenidoException } from '../../../modules/administrativo/application/exceptions/gestion-contenido.exception';
import { LimiteBitacoraInvalidoException } from '../../../modules/administrativo/application/exceptions/limite-bitacora-invalido.exception';
import { ListadoIndicadoresException } from '../../../modules/administrativo/application/exceptions/listado-indicadores.exception';
import { ParticipanteCohorteException } from '../../../modules/administrativo/application/exceptions/participante-cohorte.exception';
import { PermisoIndividualException } from '../../../modules/administrativo/application/exceptions/permiso-individual.exception';
import { RegistroAuditoriaException } from '../../../modules/administrativo/application/exceptions/registro-auditoria.exception';
import { SeguimientoIndividualException } from '../../../modules/administrativo/application/exceptions/seguimiento-individual.exception';
import { SeguimientoNoDisponibleException } from '../../../modules/administrativo/application/exceptions/seguimiento-no-disponible.exception';
import { VistaAgregadaNoDisponibleException } from '../../../modules/administrativo/application/exceptions/vista-agregada-no-disponible.exception';
import { ConsultaContenidoVigenteChatException } from '../../../modules/chat/application/exceptions/consulta-contenido-vigente-chat.exception';
import { ContenidoNodoNoDisponibleException } from '../../../modules/chat/application/exceptions/contenido-nodo-no-disponible.exception';
import { CursorSesionesInvalidoException } from '../../../modules/chat/application/exceptions/cursor-sesiones-invalido.exception';
import { HistorialConversacionalInconsistenteException } from '../../../modules/chat/application/exceptions/historial-conversacional-inconsistente.exception';
import { PersistenciaArbolConversacionalException } from '../../../modules/chat/application/exceptions/persistencia-arbol-conversacional.exception';
import { RecursoConversacionalNoDisponibleException } from '../../../modules/chat/application/exceptions/recurso-conversacional-no-disponible.exception';
import { SolicitudActualizacionVaciaException } from '../../../modules/chat/application/exceptions/solicitud-actualizacion-vacia.exception';
import { ModalidadNoConfiguradaException } from '../../../modules/chat/domain/exceptions/contexto.exceptions';
import { PerfilClinicoIncompletoException } from '../../../modules/chat/domain/exceptions/contexto.exceptions';
import { EstadoFlujoInvalidoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoConversacionalNoEncontradoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoConversacionalNoEditableException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoPersonalizadoNoEncontradoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { PerfilClinicoArbolInvalidoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoPersonalizadoArchivadoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { VersionPersonalizadaNoClonableException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoPersonalizadoYaArchivadoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { VersionPersonalizadaDuplicadaException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { VersionSosDuplicadaException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoPersonalizadoPublicadoExistenteException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { EliminacionArbolPersonalizadoProhibidaException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoPublicadoUnicoExistenteException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { FlujoSosInvalidoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { ModalidadSosRutaPropiaException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { NodoCapturaPerfilInvalidoException } from '../../../modules/chat/domain/exceptions/flujo.exceptions';
import { CoberturaTransicionesIncompletaException } from '../../../modules/chat/domain/exceptions/grafo.exceptions';
import { GrafoInvalidoException } from '../../../modules/chat/domain/exceptions/grafo.exceptions';
import { NodoInicialInexistenteException } from '../../../modules/chat/domain/exceptions/grafo.exceptions';
import { NodosHuerfanosException } from '../../../modules/chat/domain/exceptions/grafo.exceptions';
import { CicloConversacionalNoPermitidoException } from '../../../modules/chat/domain/exceptions/grafo.exceptions';
import { ConteoElegibilidadInvalidoException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { AsignacionNoVigenteException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { SinAsignacionesVigentesException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { ModalidadNoGrupalException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { SinParticipantesActivosException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { PerfilesIncompletosException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { TransicionConcurrenteException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { ModalidadUsuarioYaInicializadaException } from '../../../modules/chat/domain/exceptions/modalidad.exceptions';
import { NodoActualNoEncontradoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoFueraDeFlujoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoConversacionalNoEncontradoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoConversacionalDuplicadoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoInicialDuplicadoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { TipoNodoNoEncontradoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { ContenidoCronogramaNoEncontradoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { OrdenNodoInicialInvalidoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { OrdenNodoDuplicadoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { OrdenNodoConSaltoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoInicialYFinalException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoFinalConEntradaException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoFinalConSalidasException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoFinalConCapturaException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { NodoFinalDuplicadoException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { CapturaPerfilInvalidaException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { TransicionesAfectadasException } from '../../../modules/chat/domain/exceptions/nodo.exceptions';
import { SinSesionConversacionalException } from '../../../modules/chat/domain/exceptions/perfil-clinico-vigente.exceptions';
import { ValorClinicoInvalidoException } from '../../../modules/chat/domain/exceptions/perfil-clinico-vigente.exceptions';
import { ReglaValidacionNoEncontradaException } from '../../../modules/chat/domain/exceptions/regla-validacion.exceptions';
import { ReglaValidacionInvalidaException } from '../../../modules/chat/domain/exceptions/regla-validacion.exceptions';
import { RespuestaConversacionalNoEncontradaException } from '../../../modules/chat/domain/exceptions/respuesta.exceptions';
import { ConflictoRespuestaConversacionalException } from '../../../modules/chat/domain/exceptions/respuesta.exceptions';
import { NodoEnEsperaCronogramaException } from '../../../modules/chat/domain/exceptions/respuesta.exceptions';
import { RespuestaUsuarioInvalida as Caso87 } from '../../../modules/chat/domain/exceptions/respuesta.exceptions';
import { SesionConversacionalNoEncontradaException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { SesionErrorConfiguracionException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { SesionNoReanudableException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { SesionNoPausableException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { EstadoSesionInconsistenteException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { SesionActivaExistenteException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { ArbolYaCompletadoException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { ParticipanteNoEncontradoException } from '../../../modules/chat/domain/exceptions/sesion.exceptions';
import { SinFlujoSosException } from '../../../modules/chat/domain/exceptions/sos.exceptions';
import { IntervencionSosEnCursoException } from '../../../modules/chat/domain/exceptions/sos.exceptions';
import { IntervencionSosNoEncontradaException } from '../../../modules/chat/domain/exceptions/sos.exceptions';
import { IntervencionSosFinalizadaException } from '../../../modules/chat/domain/exceptions/sos.exceptions';
import { TiempoSosAgotadoException } from '../../../modules/chat/domain/exceptions/sos.exceptions';
import { DefinicionVariableInvalidaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableDuplicadaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableNoEncontradaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableEnUsoPublicadoException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableNodoInvalidaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableNoValidaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { VariableDeshabilitadaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { NodoFinalConVariableException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { TipoEntradaIncompatibleException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { OpcionesFueraDeTaxonomiaException } from '../../../modules/chat/domain/exceptions/taxonomia.exceptions';
import { NodoDestinoNoEncontradoException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { NodoOrigenNoEncontradoException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { TransicionConversacionalNoEncontradaException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { OrdenTransicionDuplicadoException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { OperadorCondicionIncompatibleException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { TransicionAutorreferenciadaException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { TransicionHaciaNodoInicialException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { TransicionPorDefectoDuplicadaException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { DestinoIgualAlPorDefectoException } from '../../../modules/chat/domain/exceptions/transicion.exceptions';
import { UnidadTemporalFlujoNoEncontradaException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { UnidadSoloGrupalException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { FlujoSinUnidadTemporalException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { DiaUnidadFueraDeRangoException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { ContenidoFueraDeUnidadException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { FlujoNoAjustadoAUnidadException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { UnidadNoIniciadaException } from '../../../modules/chat/domain/exceptions/unidad.exceptions';
import { AlcanceSesionInsuficienteException } from '../../../modules/usuarios/domain/exeption/alcance-sesion-insuficiente.exception';
import { CodigoRecuperacionInvalidoException } from '../../../modules/usuarios/domain/exeption/codigo-recuperacion-invaliado.exeption';
import { ConsentimientoDesactualizadoException } from '../../../modules/usuarios/domain/exeption/ConsentimientoDesactualizadoException';
import { CredencialesInvalidasException } from '../../../modules/usuarios/domain/exeption/credenciales-invalidas.exception';
import { CsrfTokenInvalidoException } from '../../../modules/usuarios/domain/exeption/csrf-token-invalido.exception';
import { FechaNacimientoInvalidaException } from '../../../modules/usuarios/domain/exeption/fecha-nacimiento-invalida.exception';
import { SesionNoActivaException } from '../../../modules/usuarios/domain/exeption/sesion-no-activa.exception';
import { UsuarioAsociadoNoEncontradoException } from '../../../modules/usuarios/domain/exeption/usuario-asociado-no-encontrado.exception.ts';
import { UsuarioMenorEdadException } from '../../../modules/usuarios/domain/exeption/usuario-menor-edad.exception';
import { UsuarioNoEncontradoException } from '../../../modules/usuarios/domain/exeption/usuario-no-encontrado.exception';
import { CambioEstadoContenidoInvalidoException } from '../../../modules/cronograma/domain/exeption/contenido/cambio-estado-contenido-invalido.exception';
import { ConsultaContenidoVigenteException } from '../../../modules/cronograma/application/ports/consulta-contenido-vigente.exception';
import { ContenidoNoAsociadoException } from '../../../modules/cronograma/domain/exeption/contenido/contenido-no-asociado.exeption';
import { ContenidoNoEncontradoException } from '../../../modules/cronograma/domain/exeption/contenido/contenido-no-encontrado.exception';
import { ContenidoNoProgramadoException } from '../../../modules/cronograma/domain/exeption/contenido/contenido-no-programado.exeption';
import { ContenidoUnicaUnidadTemporalException } from '../../../modules/cronograma/domain/exeption/contenido/contenido-unica-unidad-temporal.exeption';
import { DatosEventoContenidoInvalidosException } from '../../../modules/cronograma/domain/exeption/contenido/datos-evento-contenido-invalidos.exception';
import { EventoContenidoDuplicadoException } from '../../../modules/cronograma/domain/exeption/contenido/evento-contenido-duplicado.exception';
import { PublicacionEventoContenidoException } from '../../../modules/cronograma/application/ports/publicacion-evento-contenido.exception';
import { ContenidoCronogramaActivoException } from '../../../modules/cronograma/domain/exeption/contenido-cronograma/contenido-cronograma-activo.exception';
import { ContenidoCronogramaContenidoNoEncontradoException } from '../../../modules/cronograma/domain/exeption/contenido-cronograma/contenido-cronograma-contenido-no-encontrado.exeption';
import { contenidoCronogramadoEstadoInavilitadoParaEliminacionException } from '../../../modules/cronograma/domain/exeption/contenido-cronograma/contenido-cronogramado-estado-inavilitado.exeption';
import { unidadTemporalConContenidoException } from '../../../modules/cronograma/domain/exeption/contenido-cronograma/unidad-temporal-con-contenido.exeption';
import { CalculoUbicacionTemporalException } from '../../../modules/cronograma/application/ports/calculo-ubicacion-temporal.exception';
import { CondicionesInicioIncompletasException } from '../../../modules/cronograma/domain/exeption/cronograma/condiciones-inicio-incompletas.exception';
import { ConsultaInformacionTemporalException } from '../../../modules/cronograma/application/ports/consulta-informacion-temporal.exception';
import { ConsultaUbicacionesTemporalesParticipantesException } from '../../../modules/cronograma/application/ports/consulta-ubicaciones-temporales-participantes.exception';
import { CronogramaActivoUsuarioNoEncontradoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-activo-usuario-no-encontrado.exception';
import { CronogramaBaseInactivoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-base-inactivo.exception';
import { CronogramaBaseNoDisponibleException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-base-no-disponible.exception';
import { CronogramaNoActivoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-no-activo.exeptio';
import { CronogramaNoEncontradoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-no-encontrado.exeption';
import { CronogramaNoInactivoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-no-inactivo.exeption';
import { CronogramaSinContenidoProgramadoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-sin-contenido-programado.exeption';
import { CronogramaSinUnidadesTemporalesException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { CronogramaUsuarioActivoNoEncontradoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-usuario-activo-no-encontrado.exception';
import { CronogramaUsuarioNoAsignadoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-usuario-no-asignado.exception';
import { CronogramaUsuarioYaInicializadoException } from '../../../modules/cronograma/domain/exeption/cronograma/cronograma-usuario-ya-inicializado.exception';
import { FechaInicioNoHayaPasoException } from '../../../modules/cronograma/domain/exeption/cronograma/fecha-inicio-no-haya-paso.exeption';
import { FechaInicioUsuarioNoRegistradaException } from '../../../modules/cronograma/domain/exeption/cronograma/fecha-inicio-usuario-no-registrada.exception';
import { InicializacionCronogramaPersistenciaException } from '../../../modules/cronograma/application/ports/inicializacion-cronograma-persistencia.exception';
import { ValidacionConsistenciaCronogramaException } from '../../../modules/cronograma/application/ports/validar-consistencia-cronograma.exeption';
import { ModuloConsultaContenidoNoAutorizadoException } from '../../../modules/cronograma/domain/exeption/modulo/modulo-consulta-contenido-no-autorizado.exception';
import { ModuloDestinoNoDisponibleException } from '../../../modules/cronograma/domain/exeption/modulo/modulo-destino-no-disponible.exception';
import { ModuloEventoNoAutorizadoException } from '../../../modules/cronograma/domain/exeption/modulo/modulo-evento-no-autorizado.exception';
import { AnulacionPausaAdministrativaException } from '../../../modules/cronograma/application/ports/anulacion-pausa-administrativa.exception';
import { ConsultaPausasAdministrativasException } from '../../../modules/cronograma/application/ports/consulta-pausas-administrativas.exception';
import { FechaInicioPausaFueraRangoException } from '../../../modules/cronograma/domain/exeption/pausa-administrativa/fecha-inicio-pausa-fuera-rango.exception';
import { FechasPausaInvalidasException } from '../../../modules/cronograma/domain/exeption/pausa-administrativa/fechas-pausa-invalidas.exception';
import { PausaAdministrativaNoEncontradaException } from '../../../modules/cronograma/domain/exeption/pausa-administrativa/pausa-administrativa-no-encontrada.exception';
import { PausaAdministrativaSolapadaException } from '../../../modules/cronograma/domain/exeption/pausa-administrativa/pausa-administrativa-solapada.exception';
import { ActualizacionRecursoInvalidaException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/actualizacion-recurso-invalida.exception';
import { AlmacenamientoRecursoNoDisponibleException } from '../../../modules/cronograma/application/ports/almacenamiento-recurso-no-disponible.exception';
import { DatosRecursoIncoherentesException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/datos-recurso-incoherentes.exception';
import { ListaRecursosReordenamientoInvalidaException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/lista-recursos-reordenamiento-invalida.exception';
import { MetadatosRecursoNoCoincidenException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/metadatos-recurso-no-coinciden.exception';
import { MimeTypeRecursoIncompatibleException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/mime-type-recurso-incompatible.exception';
import { OrdenRecursoDuplicadoException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/orden-recurso-duplicado.exception';
import { RecursoContenidoActivoException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/recurso-contenido-activo.exception';
import { RecursoMultimediaNoAlmacenadoException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/recurso-multimedia-no-almacenado.exception';
import { RecursoNoEncontradoException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/recurso-no-encontrado.exception';
import { RecursoSinModuloDestinoException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/recurso-sin-modulo-destino.exception';
import { TipoRecursoNoMultimediaException } from '../../../modules/cronograma/domain/exeption/recurso-contenido/tipo-recurso-no-multimedia.exception';
import { UnidadConNodosFueraDeRangoException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import { UnidadConFlujoPublicadoException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import { ContenidoUsadoEnFlujoException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import { UnidadesSinFlujoPublicadoException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import { NodosFueraDeUnidadException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import { SolapamientoUnidadTemporalException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/solapamiento-unidad-temporal.exeption';
import { unidadTemporalEnEjecucionException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-en-ejecucion.expetion';
import { unidadTemporalFinalizadaException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-finalizada.expetion';
import { UnidadTemporalNoEncontradaException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-no-encotrada.exception';
import { UnidadTemporalNoPerteneceACronogramaException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-no-pertence-cronograma.expetion';
import { unidadTemporalUsadaPorUsuariosException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-usada-por-usuarios.expetion';
import { unidadTemporalUtilizadaPorUsuariosException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidad-temporal-utilizada-por-usuarios.exeption';
import { UnidadesTemporalesNoContinuasException } from '../../../modules/cronograma/domain/exeption/unidades-temporales/unidades-temporales-no-continuas.exception';
import { DatosUsuarioInconsistentesException } from '../../../modules/cronograma/domain/exeption/utils/datos-usuario-inconsistentes.exception';
import { DisponibilidadFueraDeRangoException } from '../../../modules/cronograma/domain/exeption/utils/disponibilidad-fuera-de-rango.exeption';
import { FechasInconsistentesException } from '../../../modules/cronograma/domain/exeption/utils/fechas-incosistentes.exeption';
import { SolapamientoConLimiteException } from '../../../modules/cronograma/domain/exeption/utils/solapamineto-con-limite.exeption';

type CasoExcepcion = { nombre: string; error: () => Error; ruta?: string };
const fecha = new Date('2026-12-08T12:00:00Z');
const tramo = { nombre: 'Unidad', fechaInicio: fecha, fechaFin: fecha };
function caso(
  nombre: string,
  error: () => Error,
  ruta?: string,
): CasoExcepcion {
  return { nombre, error, ruta };
}
function construir(clase: new (...args: never[]) => Error, ...args: unknown[]) {
  return () => new clase(...(args as never[]));
}
export const casosExcepciones = [
  caso(
    'CohorteActivaAmbiguaException',
    construir(CohorteActivaAmbiguaException),
  ),
  caso('CohorteActivaCambioException', construir(CohorteActivaCambioException)),
  caso(
    'CohorteActivaNoEncontradaException',
    construir(CohorteActivaNoEncontradaException, 'dato de prueba'),
  ),
  caso(
    'CohorteException/ERROR_CONSULTA_COHORTE',
    construir(CohorteException, 'ERROR_CONSULTA_COHORTE'),
  ),
  caso(
    'CohorteException/NOMBRE_COHORTE_DUPLICADO',
    construir(CohorteException, 'NOMBRE_COHORTE_DUPLICADO'),
  ),
  caso(
    'CohorteException/COHORTE_SIN_CAMBIOS',
    construir(CohorteException, 'COHORTE_SIN_CAMBIOS'),
  ),
  caso(
    'CohorteException/COHORTE_NO_ENCONTRADA',
    construir(CohorteException, 'COHORTE_NO_ENCONTRADA'),
  ),
  caso(
    'CohorteException/NOMBRE_COHORTE_INVALIDO',
    construir(CohorteException, 'NOMBRE_COHORTE_INVALIDO'),
  ),
  caso(
    'CohorteException/FECHAS_COHORTE_INVALIDAS',
    construir(CohorteException, 'FECHAS_COHORTE_INVALIDAS'),
  ),
  caso(
    'CohorteException/CRONOGRAMA_NO_ENCONTRADO',
    construir(CohorteException, 'CRONOGRAMA_NO_ENCONTRADO'),
  ),
  caso(
    'CohorteException/CRONOGRAMA_NO_ACTIVO',
    construir(CohorteException, 'CRONOGRAMA_NO_ACTIVO'),
  ),
  caso(
    'CohorteException/CRONOGRAMA_BASE_NO_ASIGNABLE',
    construir(CohorteException, 'CRONOGRAMA_BASE_NO_ASIGNABLE'),
  ),
  caso(
    'CohorteException/CRONOGRAMA_YA_ASIGNADO_A_COHORTE',
    construir(CohorteException, 'CRONOGRAMA_YA_ASIGNADO_A_COHORTE'),
  ),
  caso(
    'CohorteException/FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA',
    construir(CohorteException, 'FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA'),
  ),
  caso(
    'CohorteException/FECHA_INICIO_COHORTE_NO_EDITABLE',
    construir(CohorteException, 'FECHA_INICIO_COHORTE_NO_EDITABLE'),
  ),
  caso(
    'CohorteException/TRANSICION_COHORTE_INVALIDA',
    construir(CohorteException, 'TRANSICION_COHORTE_INVALIDA'),
  ),
  caso(
    'CohorteException/PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA',
    construir(CohorteException, 'PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA'),
  ),
  caso(
    'CohorteException/ROL_INVALIDO',
    construir(CohorteException, 'ROL_INVALIDO'),
  ),
  caso(
    'CohorteException/ERROR_PERSISTENCIA_COHORTE',
    construir(CohorteException, 'ERROR_PERSISTENCIA_COHORTE'),
  ),
  caso(
    'ConstruccionSerieTemporalException',
    construir(ConstruccionSerieTemporalException),
  ),
  caso('ConsultaDashboardException', construir(ConsultaDashboardException)),
  caso(
    'ConsultaDiarioInvalidaException',
    construir(ConsultaDiarioInvalidaException),
  ),
  caso(
    'ConsultaFiltradaException/RANGO_FECHAS_INVALIDO',
    construir(ConsultaFiltradaException, 'RANGO_FECHAS_INVALIDO'),
  ),
  caso(
    'ConsultaFiltradaException/FILTRO_MODALIDAD_INVALIDO',
    construir(ConsultaFiltradaException, 'FILTRO_MODALIDAD_INVALIDO'),
  ),
  caso(
    'ConsultaFiltradaException/VISTA_OBJETIVO_INVALIDA',
    construir(ConsultaFiltradaException, 'VISTA_OBJETIVO_INVALIDA'),
  ),
  caso(
    'ConsultaFiltradaException/UNIDAD_TEMPORAL_NO_ENCONTRADA',
    construir(ConsultaFiltradaException, 'UNIDAD_TEMPORAL_NO_ENCONTRADA'),
  ),
  caso(
    'ConsultaFiltradaException/COHORTES_INSUFICIENTES',
    construir(ConsultaFiltradaException, 'COHORTES_INSUFICIENTES'),
  ),
  caso(
    'ConsultaFiltradaException/LIMITE_COHORTES_EXCEDIDO',
    construir(ConsultaFiltradaException, 'LIMITE_COHORTES_EXCEDIDO'),
  ),
  caso(
    'ConsultaFiltradaException/COHORTES_INVALIDAS',
    construir(ConsultaFiltradaException, 'COHORTES_INVALIDAS'),
  ),
  caso(
    'ConsultaFiltradaException/COHORTE_NO_ENCONTRADA',
    construir(ConsultaFiltradaException, 'COHORTE_NO_ENCONTRADA'),
  ),
  caso(
    'ConsultaFiltradaException/INDICADORES_INVALIDOS',
    construir(ConsultaFiltradaException, 'INDICADORES_INVALIDOS'),
  ),
  caso(
    'ConsultaFiltradaException/COHORTES_SIN_INDICADORES',
    construir(ConsultaFiltradaException, 'COHORTES_SIN_INDICADORES'),
  ),
  caso(
    'ConsultaFiltradaException/ERROR_CONSULTA_FILTRADA',
    construir(ConsultaFiltradaException, 'ERROR_CONSULTA_FILTRADA'),
  ),
  caso(
    'ConsultaVistaAgregadaException',
    construir(ConsultaVistaAgregadaException, 'dato de prueba'),
  ),
  caso(
    'CursorBitacoraInvalidoException',
    construir(CursorBitacoraInvalidoException),
  ),
  caso(
    'ExportacionCsvException/ACCESO_DENEGADO',
    construir(ExportacionCsvException, 'ACCESO_DENEGADO'),
  ),
  caso(
    'ExportacionCsvException/COHORTE_NO_ACTIVA',
    construir(ExportacionCsvException, 'COHORTE_NO_ACTIVA'),
  ),
  caso(
    'ExportacionCsvException/SIN_INDICADORES_CONSOLIDADOS',
    construir(ExportacionCsvException, 'SIN_INDICADORES_CONSOLIDADOS'),
  ),
  caso(
    'ExportacionCsvException/ERROR_GENERACION_CSV',
    construir(ExportacionCsvException, 'ERROR_GENERACION_CSV'),
  ),
  caso(
    'ExportacionIndividualException/PARTICIPANTE_NO_ENCONTRADO',
    construir(ExportacionIndividualException, 'PARTICIPANTE_NO_ENCONTRADO'),
  ),
  caso(
    'ExportacionIndividualException/INCONSISTENCIA_PARTICIPANTE',
    construir(ExportacionIndividualException, 'INCONSISTENCIA_PARTICIPANTE'),
  ),
  caso(
    'ExportacionIndividualException/SIN_INDICADORES',
    construir(ExportacionIndividualException, 'SIN_INDICADORES'),
  ),
  caso(
    'ExportacionIndividualException/M05_NO_DISPONIBLE',
    construir(ExportacionIndividualException, 'M05_NO_DISPONIBLE'),
  ),
  caso(
    'ExportacionIndividualException/EXPORTACION_ABORTADA',
    construir(ExportacionIndividualException, 'EXPORTACION_ABORTADA'),
  ),
  caso(
    'FuentesDashboardNoDisponiblesException',
    construir(FuentesDashboardNoDisponiblesException, {
      id_cohorte: 'cohorte',
      vista_conductual: null,
    }),
  ),
  caso(
    'GestionAlertaException/ALERTA_NO_ENCONTRADA',
    construir(GestionAlertaException, 'ALERTA_NO_ENCONTRADA'),
  ),
  caso(
    'GestionAlertaException/ALERTA_YA_ATENDIDA',
    construir(GestionAlertaException, 'ALERTA_YA_ATENDIDA'),
  ),
  caso(
    'GestionAlertaException/ALERTA_NO_ACTIVA',
    construir(GestionAlertaException, 'ALERTA_NO_ACTIVA'),
  ),
  caso(
    'GestionAlertaException/MOTIVO_INVALIDO',
    construir(GestionAlertaException, 'MOTIVO_INVALIDO'),
  ),
  caso(
    'GestionAlertaException/COHORTE_NO_ENCONTRADA',
    construir(GestionAlertaException, 'COHORTE_NO_ENCONTRADA'),
  ),
  caso(
    'GestionAlertaException/M05_NO_DISPONIBLE',
    construir(GestionAlertaException, 'M05_NO_DISPONIBLE'),
  ),
  caso(
    'GestionAlertaException/ERROR_TRANSACCION',
    construir(GestionAlertaException, 'ERROR_TRANSACCION'),
  ),
  caso(
    'GestionContenidoException/MENSAJE_INCOMPLETO',
    construir(GestionContenidoException, 'MENSAJE_INCOMPLETO', []),
  ),
  caso(
    'GestionContenidoException/MENSAJE_NO_ENCONTRADO',
    construir(GestionContenidoException, 'MENSAJE_NO_ENCONTRADO', []),
  ),
  caso(
    'GestionContenidoException/TERMINOS_RESTRINGIDOS',
    construir(GestionContenidoException, 'TERMINOS_RESTRINGIDOS', []),
  ),
  caso(
    'GestionContenidoException/LISTA_TERMINOS_INVALIDA',
    construir(GestionContenidoException, 'LISTA_TERMINOS_INVALIDA', []),
  ),
  caso(
    'GestionContenidoException/LISTA_TERMINOS_NO_CONFIGURADA',
    construir(GestionContenidoException, 'LISTA_TERMINOS_NO_CONFIGURADA', []),
  ),
  caso(
    'GestionContenidoException/CONTENIDO_NO_PERMITIDO',
    construir(GestionContenidoException, 'CONTENIDO_NO_PERMITIDO', []),
  ),
  caso(
    'GestionContenidoException/MOMENTO_INVALIDO',
    construir(GestionContenidoException, 'MOMENTO_INVALIDO', []),
  ),
  caso(
    'GestionContenidoException/MENSAJE_ACTIVO_SIN_MOMENTO',
    construir(GestionContenidoException, 'MENSAJE_ACTIVO_SIN_MOMENTO', []),
  ),
  caso(
    'GestionContenidoException/ERROR_GUARDAR_MENSAJE',
    construir(GestionContenidoException, 'ERROR_GUARDAR_MENSAJE', []),
  ),
  caso(
    'GestionContenidoException/ERROR_GUARDAR_TERMINOS',
    construir(GestionContenidoException, 'ERROR_GUARDAR_TERMINOS', []),
  ),
  caso(
    'GestionContenidoException/CAPITULO_INCOMPLETO',
    construir(GestionContenidoException, 'CAPITULO_INCOMPLETO', []),
  ),
  caso(
    'GestionContenidoException/CAPITULO_NO_ENCONTRADO',
    construir(GestionContenidoException, 'CAPITULO_NO_ENCONTRADO', []),
  ),
  caso(
    'GestionContenidoException/CAPITULO_EN_USO',
    construir(GestionContenidoException, 'CAPITULO_EN_USO', []),
  ),
  caso(
    'GestionContenidoException/ORDEN_CAPITULO_DUPLICADO',
    construir(GestionContenidoException, 'ORDEN_CAPITULO_DUPLICADO', []),
  ),
  caso(
    'GestionContenidoException/ARQUITECTURA_NARRATIVA_INVALIDA',
    construir(GestionContenidoException, 'ARQUITECTURA_NARRATIVA_INVALIDA', []),
  ),
  caso(
    'GestionContenidoException/CAPITULO_SIN_UNIDAD_TEMPORAL',
    construir(GestionContenidoException, 'CAPITULO_SIN_UNIDAD_TEMPORAL', []),
  ),
  caso(
    'GestionContenidoException/LOGRO_INCOMPLETO',
    construir(GestionContenidoException, 'LOGRO_INCOMPLETO', []),
  ),
  caso(
    'GestionContenidoException/LOGRO_NO_ENCONTRADO',
    construir(GestionContenidoException, 'LOGRO_NO_ENCONTRADO', []),
  ),
  caso(
    'GestionContenidoException/REFERENCIA_NARRATIVA_INVALIDA',
    construir(GestionContenidoException, 'REFERENCIA_NARRATIVA_INVALIDA', []),
  ),
  caso(
    'GestionContenidoException/RECURSO_VISUAL_INVALIDO',
    construir(GestionContenidoException, 'RECURSO_VISUAL_INVALIDO', []),
  ),
  caso(
    'GestionContenidoException/REGLA_NIVEL_INCOMPLETA',
    construir(GestionContenidoException, 'REGLA_NIVEL_INCOMPLETA', []),
  ),
  caso(
    'GestionContenidoException/PARAMETRO_INVALIDO',
    construir(GestionContenidoException, 'PARAMETRO_INVALIDO', []),
  ),
  caso(
    'GestionContenidoException/MODULO_NOTIFICACIONES_NO_DISPONIBLE',
    construir(
      GestionContenidoException,
      'MODULO_NOTIFICACIONES_NO_DISPONIBLE',
      [],
    ),
  ),
  caso(
    'GestionContenidoException/MODULO_NARRATIVO_NO_DISPONIBLE',
    construir(GestionContenidoException, 'MODULO_NARRATIVO_NO_DISPONIBLE', []),
  ),
  caso(
    'LimiteBitacoraInvalidoException',
    construir(LimiteBitacoraInvalidoException),
  ),
  caso(
    'ListadoIndicadoresException/PARAMETRO_INVALIDO',
    construir(ListadoIndicadoresException, 'PARAMETRO_INVALIDO'),
  ),
  caso(
    'ListadoIndicadoresException/COHORTE_NO_ENCONTRADA',
    construir(ListadoIndicadoresException, 'COHORTE_NO_ENCONTRADA'),
  ),
  caso(
    'ListadoIndicadoresException/M05_NO_DISPONIBLE',
    construir(ListadoIndicadoresException, 'M05_NO_DISPONIBLE'),
  ),
  caso(
    'ListadoIndicadoresException/ERROR_LISTADO_INDICADORES',
    construir(ListadoIndicadoresException, 'ERROR_LISTADO_INDICADORES'),
  ),
  caso(
    'ParticipanteCohorteException/COHORTE_NO_ACTIVA',
    construir(ParticipanteCohorteException, 'COHORTE_NO_ACTIVA'),
  ),
  caso(
    'ParticipanteCohorteException/PARTICIPANTE_NO_ENCONTRADO',
    construir(ParticipanteCohorteException, 'PARTICIPANTE_NO_ENCONTRADO'),
  ),
  caso(
    'ParticipanteCohorteException/PARTICIPANTE_NO_ASIGNADO',
    construir(ParticipanteCohorteException, 'PARTICIPANTE_NO_ASIGNADO'),
  ),
  caso(
    'ParticipanteCohorteException/PARTICIPANTE_YA_ASIGNADO',
    construir(ParticipanteCohorteException, 'PARTICIPANTE_YA_ASIGNADO'),
  ),
  caso(
    'ParticipanteCohorteException/PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA',
    construir(
      ParticipanteCohorteException,
      'PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA',
    ),
  ),
  caso(
    'ParticipanteCohorteException/PARTICIPANTE_NO_CUMPLE_REQUISITOS',
    construir(
      ParticipanteCohorteException,
      'PARTICIPANTE_NO_CUMPLE_REQUISITOS',
    ),
  ),
  caso(
    'ParticipanteCohorteException/CRONOGRAMA_BASE_NO_DISPONIBLE',
    construir(ParticipanteCohorteException, 'CRONOGRAMA_BASE_NO_DISPONIBLE'),
  ),
  caso(
    'ParticipanteCohorteException/ERROR_PERSISTENCIA_PARTICIPANTES',
    construir(ParticipanteCohorteException, 'ERROR_PERSISTENCIA_PARTICIPANTES'),
  ),
  caso(
    'PermisoIndividualException/PARAMETRO_INVALIDO',
    construir(PermisoIndividualException, 'PARAMETRO_INVALIDO'),
  ),
  caso(
    'PermisoIndividualException/PARTICIPANTE_NO_ENCONTRADO',
    construir(PermisoIndividualException, 'PARTICIPANTE_NO_ENCONTRADO'),
  ),
  caso(
    'PermisoIndividualException/PERMISO_NO_ENCONTRADO',
    construir(PermisoIndividualException, 'PERMISO_NO_ENCONTRADO'),
  ),
  caso(
    'PermisoIndividualException/PERMISO_YA_VIGENTE',
    construir(PermisoIndividualException, 'PERMISO_YA_VIGENTE'),
  ),
  caso(
    'PermisoIndividualException/PERMISO_YA_REVOCADO',
    construir(PermisoIndividualException, 'PERMISO_YA_REVOCADO'),
  ),
  caso(
    'PermisoIndividualException/AUTOCONCESION_NO_PERMITIDA',
    construir(PermisoIndividualException, 'AUTOCONCESION_NO_PERMITIDA'),
  ),
  caso(
    'PermisoIndividualException/ROL_INVALIDO_PARA_OPERACION',
    construir(PermisoIndividualException, 'ROL_INVALIDO_PARA_OPERACION'),
  ),
  caso(
    'PermisoIndividualException/VIGENCIA_INVALIDA',
    construir(PermisoIndividualException, 'VIGENCIA_INVALIDA'),
  ),
  caso(
    'PermisoIndividualException/ERROR_PERSISTENCIA_PERMISOS',
    construir(PermisoIndividualException, 'ERROR_PERSISTENCIA_PERMISOS'),
  ),
  caso('RegistroAuditoriaException', construir(RegistroAuditoriaException)),
  caso(
    'SeguimientoIndividualException/PARTICIPANTE_NO_ENCONTRADO',
    construir(SeguimientoIndividualException, 'PARTICIPANTE_NO_ENCONTRADO'),
  ),
  caso(
    'SeguimientoIndividualException/INCONSISTENCIA_PARTICIPANTE',
    construir(SeguimientoIndividualException, 'INCONSISTENCIA_PARTICIPANTE'),
  ),
  caso(
    'SeguimientoIndividualException/M05_NO_DISPONIBLE',
    construir(SeguimientoIndividualException, 'M05_NO_DISPONIBLE'),
  ),
  caso(
    'SeguimientoIndividualException/M06_NO_DISPONIBLE',
    construir(SeguimientoIndividualException, 'M06_NO_DISPONIBLE'),
  ),
  caso(
    'SeguimientoIndividualException/M07_NO_DISPONIBLE',
    construir(SeguimientoIndividualException, 'M07_NO_DISPONIBLE'),
  ),
  caso(
    'SeguimientoIndividualException/ERROR_CONSULTA_SEGUIMIENTO',
    construir(SeguimientoIndividualException, 'ERROR_CONSULTA_SEGUIMIENTO'),
  ),
  caso(
    'SeguimientoIndividualException/ERROR_CONSULTA_NARRATIVA',
    construir(SeguimientoIndividualException, 'ERROR_CONSULTA_NARRATIVA'),
  ),
  caso(
    'SeguimientoIndividualException/ERROR_CONSULTA_NOTIFICACIONES',
    construir(SeguimientoIndividualException, 'ERROR_CONSULTA_NOTIFICACIONES'),
  ),
  caso(
    'SeguimientoNoDisponibleException',
    construir(SeguimientoNoDisponibleException),
  ),
  caso(
    'VistaAgregadaNoDisponibleException',
    construir(VistaAgregadaNoDisponibleException, {
      id_cohorte: 'cohorte',
      estado: 'NO_DISPONIBLE',
      datos: null,
    }),
  ),
  caso(
    'ConsultaContenidoVigenteChatException',
    construir(ConsultaContenidoVigenteChatException),
  ),
  caso(
    'ContenidoNodoNoDisponibleException',
    construir(ContenidoNodoNoDisponibleException),
  ),
  caso(
    'CursorSesionesInvalidoException',
    construir(CursorSesionesInvalidoException),
  ),
  caso(
    'HistorialConversacionalInconsistenteException',
    construir(HistorialConversacionalInconsistenteException),
  ),
  caso(
    'PersistenciaArbolConversacionalException',
    construir(PersistenciaArbolConversacionalException),
  ),
  caso(
    'RecursoConversacionalNoDisponibleException',
    construir(RecursoConversacionalNoDisponibleException),
  ),
  caso(
    'SolicitudActualizacionVaciaException',
    construir(SolicitudActualizacionVaciaException),
  ),
  caso(
    'ModalidadNoConfiguradaException',
    construir(ModalidadNoConfiguradaException),
  ),
  caso(
    'PerfilClinicoIncompletoException',
    construir(PerfilClinicoIncompletoException),
  ),
  caso('EstadoFlujoInvalidoException', construir(EstadoFlujoInvalidoException)),
  caso(
    'FlujoConversacionalNoEncontradoException',
    construir(FlujoConversacionalNoEncontradoException),
  ),
  caso(
    'FlujoConversacionalNoEditableException',
    construir(FlujoConversacionalNoEditableException),
  ),
  caso(
    'FlujoPersonalizadoNoEncontradoException',
    construir(FlujoPersonalizadoNoEncontradoException),
  ),
  caso(
    'PerfilClinicoArbolInvalidoException',
    construir(PerfilClinicoArbolInvalidoException),
  ),
  caso(
    'FlujoPersonalizadoArchivadoException',
    construir(FlujoPersonalizadoArchivadoException),
  ),
  caso(
    'VersionPersonalizadaNoClonableException',
    construir(VersionPersonalizadaNoClonableException),
  ),
  caso(
    'FlujoPersonalizadoYaArchivadoException',
    construir(FlujoPersonalizadoYaArchivadoException),
  ),
  caso(
    'VersionPersonalizadaDuplicadaException',
    construir(VersionPersonalizadaDuplicadaException),
  ),
  caso('VersionSosDuplicadaException', construir(VersionSosDuplicadaException)),
  caso(
    'FlujoPersonalizadoPublicadoExistenteException',
    construir(FlujoPersonalizadoPublicadoExistenteException),
  ),
  caso(
    'EliminacionArbolPersonalizadoProhibidaException',
    construir(EliminacionArbolPersonalizadoProhibidaException),
  ),
  caso(
    'FlujoPublicadoUnicoExistenteException',
    construir(FlujoPublicadoUnicoExistenteException),
  ),
  caso('FlujoSosInvalidoException', construir(FlujoSosInvalidoException)),
  caso(
    'ModalidadSosRutaPropiaException',
    construir(ModalidadSosRutaPropiaException),
  ),
  caso(
    'NodoCapturaPerfilInvalidoException',
    construir(NodoCapturaPerfilInvalidoException, []),
  ),
  caso(
    'CoberturaTransicionesIncompletaException',
    construir(CoberturaTransicionesIncompletaException),
  ),
  caso('GrafoInvalidoException', construir(GrafoInvalidoException)),
  caso(
    'NodoInicialInexistenteException',
    construir(NodoInicialInexistenteException),
  ),
  caso('NodosHuerfanosException', construir(NodosHuerfanosException, 2)),
  caso(
    'CicloConversacionalNoPermitidoException',
    construir(CicloConversacionalNoPermitidoException),
  ),
  caso(
    'ConteoElegibilidadInvalidoException',
    construir(ConteoElegibilidadInvalidoException),
  ),
  caso('AsignacionNoVigenteException', construir(AsignacionNoVigenteException)),
  caso(
    'SinAsignacionesVigentesException',
    construir(SinAsignacionesVigentesException),
  ),
  caso('ModalidadNoGrupalException', construir(ModalidadNoGrupalException)),
  caso(
    'SinParticipantesActivosException',
    construir(SinParticipantesActivosException),
  ),
  caso(
    'PerfilesIncompletosException',
    construir(PerfilesIncompletosException, 2),
  ),
  caso(
    'TransicionConcurrenteException',
    construir(TransicionConcurrenteException),
  ),
  caso(
    'ModalidadUsuarioYaInicializadaException',
    construir(ModalidadUsuarioYaInicializadaException),
  ),
  caso(
    'NodoActualNoEncontradoException',
    construir(NodoActualNoEncontradoException),
  ),
  caso('NodoFueraDeFlujoException', construir(NodoFueraDeFlujoException)),
  caso(
    'NodoConversacionalNoEncontradoException',
    construir(NodoConversacionalNoEncontradoException),
  ),
  caso(
    'NodoConversacionalDuplicadoException',
    construir(NodoConversacionalDuplicadoException),
  ),
  caso(
    'NodoInicialDuplicadoException',
    construir(NodoInicialDuplicadoException),
  ),
  caso(
    'TipoNodoNoEncontradoException',
    construir(TipoNodoNoEncontradoException),
  ),
  caso(
    'ContenidoCronogramaNoEncontradoException',
    construir(ContenidoCronogramaNoEncontradoException),
  ),
  caso(
    'OrdenNodoInicialInvalidoException',
    construir(OrdenNodoInicialInvalidoException),
  ),
  caso(
    'OrdenNodoDuplicadoException',
    construir(OrdenNodoDuplicadoException, 2),
  ),
  caso(
    'OrdenNodoConSaltoException',
    construir(OrdenNodoConSaltoException, 2, 2),
  ),
  caso('NodoInicialYFinalException', construir(NodoInicialYFinalException)),
  caso('NodoFinalConEntradaException', construir(NodoFinalConEntradaException)),
  caso('NodoFinalConSalidasException', construir(NodoFinalConSalidasException)),
  caso('NodoFinalConCapturaException', construir(NodoFinalConCapturaException)),
  caso('NodoFinalDuplicadoException', construir(NodoFinalDuplicadoException)),
  caso(
    'CapturaPerfilInvalidaException',
    construir(CapturaPerfilInvalidaException, 'dato de prueba'),
  ),
  caso(
    'TransicionesAfectadasException',
    construir(TransicionesAfectadasException, []),
  ),
  caso(
    'SinSesionConversacionalException',
    construir(SinSesionConversacionalException),
  ),
  caso(
    'ValorClinicoInvalidoException',
    construir(ValorClinicoInvalidoException),
  ),
  caso(
    'ReglaValidacionNoEncontradaException',
    construir(ReglaValidacionNoEncontradaException),
  ),
  caso(
    'ReglaValidacionInvalidaException',
    construir(ReglaValidacionInvalidaException),
  ),
  caso(
    'RespuestaConversacionalNoEncontradaException',
    construir(RespuestaConversacionalNoEncontradaException),
  ),
  caso(
    'ConflictoRespuestaConversacionalException',
    construir(ConflictoRespuestaConversacionalException),
  ),
  caso(
    'NodoEnEsperaCronogramaException',
    construir(NodoEnEsperaCronogramaException),
  ),
  caso(
    'RespuestaUsuarioInvalida',
    construir(Caso87, 'dato de prueba', 'dato de prueba'),
  ),
  caso(
    'SesionConversacionalNoEncontradaException',
    construir(SesionConversacionalNoEncontradaException),
  ),
  caso(
    'SesionErrorConfiguracionException',
    construir(SesionErrorConfiguracionException),
  ),
  caso('SesionNoReanudableException', construir(SesionNoReanudableException)),
  caso('SesionNoPausableException', construir(SesionNoPausableException)),
  caso(
    'EstadoSesionInconsistenteException',
    construir(EstadoSesionInconsistenteException),
  ),
  caso(
    'SesionActivaExistenteException',
    construir(SesionActivaExistenteException),
  ),
  caso('ArbolYaCompletadoException', construir(ArbolYaCompletadoException)),
  caso(
    'ParticipanteNoEncontradoException',
    construir(ParticipanteNoEncontradoException),
  ),
  caso('SinFlujoSosException', construir(SinFlujoSosException)),
  caso(
    'IntervencionSosEnCursoException',
    construir(
      IntervencionSosEnCursoException,
      'dato de prueba',
      'dato de prueba',
    ),
  ),
  caso(
    'IntervencionSosNoEncontradaException',
    construir(IntervencionSosNoEncontradaException),
  ),
  caso(
    'IntervencionSosFinalizadaException',
    construir(IntervencionSosFinalizadaException),
  ),
  caso('TiempoSosAgotadoException', construir(TiempoSosAgotadoException)),
  caso(
    'DefinicionVariableInvalidaException',
    construir(DefinicionVariableInvalidaException, 'dato de prueba'),
  ),
  caso('VariableDuplicadaException', construir(VariableDuplicadaException)),
  caso(
    'VariableNoEncontradaException',
    construir(VariableNoEncontradaException),
  ),
  caso(
    'VariableEnUsoPublicadoException',
    construir(VariableEnUsoPublicadoException),
  ),
  caso(
    'VariableNodoInvalidaException',
    construir(VariableNodoInvalidaException),
  ),
  caso('VariableNoValidaException', construir(VariableNoValidaException)),
  caso(
    'VariableDeshabilitadaException',
    construir(VariableDeshabilitadaException),
  ),
  caso(
    'NodoFinalConVariableException',
    construir(NodoFinalConVariableException),
  ),
  caso(
    'TipoEntradaIncompatibleException',
    construir(TipoEntradaIncompatibleException),
  ),
  caso(
    'OpcionesFueraDeTaxonomiaException',
    construir(OpcionesFueraDeTaxonomiaException),
  ),
  caso(
    'NodoDestinoNoEncontradoException',
    construir(NodoDestinoNoEncontradoException),
  ),
  caso(
    'NodoOrigenNoEncontradoException',
    construir(NodoOrigenNoEncontradoException),
  ),
  caso(
    'TransicionConversacionalNoEncontradaException',
    construir(TransicionConversacionalNoEncontradaException),
  ),
  caso(
    'OrdenTransicionDuplicadoException',
    construir(OrdenTransicionDuplicadoException),
  ),
  caso(
    'OperadorCondicionIncompatibleException',
    construir(OperadorCondicionIncompatibleException, 'dato de prueba'),
  ),
  caso(
    'TransicionAutorreferenciadaException',
    construir(TransicionAutorreferenciadaException),
  ),
  caso(
    'TransicionHaciaNodoInicialException',
    construir(TransicionHaciaNodoInicialException),
  ),
  caso(
    'TransicionPorDefectoDuplicadaException',
    construir(TransicionPorDefectoDuplicadaException),
  ),
  caso(
    'DestinoIgualAlPorDefectoException',
    construir(DestinoIgualAlPorDefectoException),
  ),
  caso(
    'UnidadTemporalFlujoNoEncontradaException',
    construir(UnidadTemporalFlujoNoEncontradaException),
  ),
  caso('UnidadSoloGrupalException', construir(UnidadSoloGrupalException)),
  caso(
    'FlujoSinUnidadTemporalException',
    construir(FlujoSinUnidadTemporalException),
  ),
  caso(
    'DiaUnidadFueraDeRangoException',
    construir(DiaUnidadFueraDeRangoException, 2),
  ),
  caso(
    'ContenidoFueraDeUnidadException',
    construir(ContenidoFueraDeUnidadException),
  ),
  caso(
    'FlujoNoAjustadoAUnidadException',
    construir(FlujoNoAjustadoAUnidadException),
  ),
  caso(
    'UnidadNoIniciadaException',
    construir(UnidadNoIniciadaException, fecha),
  ),
  caso(
    'AlcanceSesionInsuficienteException',
    construir(AlcanceSesionInsuficienteException),
  ),
  caso(
    'CodigoRecuperacionInvalidoException',
    construir(CodigoRecuperacionInvalidoException),
  ),
  caso(
    'ConsentimientoDesactualizadoException',
    construir(ConsentimientoDesactualizadoException),
  ),
  caso(
    'CredencialesInvalidasException',
    construir(CredencialesInvalidasException),
  ),
  caso('CsrfTokenInvalidoException', construir(CsrfTokenInvalidoException)),
  caso(
    'FechaNacimientoInvalidaException',
    construir(FechaNacimientoInvalidaException),
  ),
  caso('SesionNoActivaException', construir(SesionNoActivaException)),
  caso(
    'UsuarioAsociadoNoEncontradoException',
    construir(UsuarioAsociadoNoEncontradoException),
  ),
  caso('UsuarioMenorEdadException', construir(UsuarioMenorEdadException)),
  caso('UsuarioNoEncontradoException', construir(UsuarioNoEncontradoException)),
  caso(
    'CambioEstadoContenidoInvalidoException',
    construir(CambioEstadoContenidoInvalidoException),
  ),
  caso(
    'ConsultaContenidoVigenteException',
    construir(ConsultaContenidoVigenteException),
  ),
  caso('ContenidoNoAsociadoException', construir(ContenidoNoAsociadoException)),
  caso(
    'ContenidoNoEncontradoException',
    construir(ContenidoNoEncontradoException),
  ),
  caso(
    'ContenidoNoProgramadoException',
    construir(ContenidoNoProgramadoException),
  ),
  caso(
    'ContenidoUnicaUnidadTemporalException',
    construir(ContenidoUnicaUnidadTemporalException),
  ),
  caso(
    'DatosEventoContenidoInvalidosException',
    construir(DatosEventoContenidoInvalidosException),
  ),
  caso(
    'EventoContenidoDuplicadoException',
    construir(EventoContenidoDuplicadoException),
  ),
  caso(
    'PublicacionEventoContenidoException',
    construir(PublicacionEventoContenidoException),
  ),
  caso(
    'ContenidoCronogramaActivoException',
    construir(ContenidoCronogramaActivoException),
  ),
  caso(
    'ContenidoCronogramaContenidoNoEncontradoException',
    construir(ContenidoCronogramaContenidoNoEncontradoException),
  ),
  caso(
    'contenidoCronogramadoEstadoInavilitadoParaEliminacionException',
    construir(
      contenidoCronogramadoEstadoInavilitadoParaEliminacionException,
      'dato de prueba',
    ),
  ),
  caso(
    'unidadTemporalConContenidoException',
    construir(unidadTemporalConContenidoException),
  ),
  caso(
    'CalculoUbicacionTemporalException',
    construir(CalculoUbicacionTemporalException),
  ),
  caso(
    'CondicionesInicioIncompletasException',
    construir(CondicionesInicioIncompletasException),
  ),
  caso(
    'ConsultaInformacionTemporalException',
    construir(ConsultaInformacionTemporalException),
  ),
  caso(
    'ConsultaUbicacionesTemporalesParticipantesException',
    construir(ConsultaUbicacionesTemporalesParticipantesException),
  ),
  caso(
    'CronogramaActivoUsuarioNoEncontradoException',
    construir(CronogramaActivoUsuarioNoEncontradoException),
  ),
  caso(
    'CronogramaBaseInactivoException',
    construir(CronogramaBaseInactivoException),
  ),
  caso(
    'CronogramaBaseNoDisponibleException',
    construir(CronogramaBaseNoDisponibleException),
  ),
  caso('CronogramaNoActivoException', construir(CronogramaNoActivoException)),
  caso(
    'CronogramaNoEncontradoException',
    construir(CronogramaNoEncontradoException),
  ),
  caso(
    'CronogramaNoInactivoException',
    construir(CronogramaNoInactivoException),
  ),
  caso(
    'CronogramaSinContenidoProgramadoException',
    construir(CronogramaSinContenidoProgramadoException),
  ),
  caso(
    'CronogramaSinUnidadesTemporalesException',
    construir(CronogramaSinUnidadesTemporalesException),
  ),
  caso(
    'CronogramaUsuarioActivoNoEncontradoException',
    construir(CronogramaUsuarioActivoNoEncontradoException),
  ),
  caso(
    'CronogramaUsuarioNoAsignadoException',
    construir(CronogramaUsuarioNoAsignadoException),
  ),
  caso(
    'CronogramaUsuarioYaInicializadoException',
    construir(CronogramaUsuarioYaInicializadoException),
  ),
  caso(
    'FechaInicioNoHayaPasoException',
    construir(FechaInicioNoHayaPasoException),
  ),
  caso(
    'FechaInicioUsuarioNoRegistradaException',
    construir(FechaInicioUsuarioNoRegistradaException),
  ),
  caso(
    'InicializacionCronogramaPersistenciaException',
    construir(InicializacionCronogramaPersistenciaException),
  ),
  caso(
    'ValidacionConsistenciaCronogramaException',
    construir(ValidacionConsistenciaCronogramaException),
  ),
  caso(
    'ModuloConsultaContenidoNoAutorizadoException',
    construir(ModuloConsultaContenidoNoAutorizadoException),
  ),
  caso(
    'ModuloDestinoNoDisponibleException',
    construir(ModuloDestinoNoDisponibleException),
  ),
  caso(
    'ModuloEventoNoAutorizadoException',
    construir(ModuloEventoNoAutorizadoException),
  ),
  caso(
    'AnulacionPausaAdministrativaException',
    construir(AnulacionPausaAdministrativaException),
  ),
  caso(
    'ConsultaPausasAdministrativasException',
    construir(ConsultaPausasAdministrativasException),
  ),
  caso(
    'FechaInicioPausaFueraRangoException',
    construir(FechaInicioPausaFueraRangoException),
  ),
  caso(
    'FechasPausaInvalidasException',
    construir(FechasPausaInvalidasException),
  ),
  caso(
    'PausaAdministrativaNoEncontradaException',
    construir(PausaAdministrativaNoEncontradaException),
  ),
  caso(
    'PausaAdministrativaSolapadaException',
    construir(PausaAdministrativaSolapadaException),
  ),
  caso(
    'ActualizacionRecursoInvalidaException',
    construir(ActualizacionRecursoInvalidaException),
  ),
  caso(
    'AlmacenamientoRecursoNoDisponibleException',
    construir(AlmacenamientoRecursoNoDisponibleException),
  ),
  caso(
    'DatosRecursoIncoherentesException',
    construir(DatosRecursoIncoherentesException),
  ),
  caso(
    'ListaRecursosReordenamientoInvalidaException',
    construir(ListaRecursosReordenamientoInvalidaException),
  ),
  caso(
    'MetadatosRecursoNoCoincidenException',
    construir(MetadatosRecursoNoCoincidenException),
  ),
  caso(
    'MimeTypeRecursoIncompatibleException',
    construir(MimeTypeRecursoIncompatibleException),
  ),
  caso(
    'OrdenRecursoDuplicadoException',
    construir(OrdenRecursoDuplicadoException),
  ),
  caso(
    'RecursoContenidoActivoException',
    construir(RecursoContenidoActivoException),
  ),
  caso(
    'RecursoMultimediaNoAlmacenadoException',
    construir(RecursoMultimediaNoAlmacenadoException),
  ),
  caso('RecursoNoEncontradoException', construir(RecursoNoEncontradoException)),
  caso(
    'RecursoSinModuloDestinoException',
    construir(RecursoSinModuloDestinoException),
  ),
  caso(
    'TipoRecursoNoMultimediaException',
    construir(TipoRecursoNoMultimediaException),
  ),
  caso(
    'UnidadConNodosFueraDeRangoException',
    construir(UnidadConNodosFueraDeRangoException, 2),
  ),
  caso(
    'UnidadConFlujoPublicadoException',
    construir(UnidadConFlujoPublicadoException),
  ),
  caso(
    'ContenidoUsadoEnFlujoException',
    construir(ContenidoUsadoEnFlujoException),
  ),
  caso(
    'UnidadesSinFlujoPublicadoException',
    construir(UnidadesSinFlujoPublicadoException, []),
  ),
  caso(
    'NodosFueraDeUnidadException',
    construir(NodosFueraDeUnidadException, []),
  ),
  caso(
    'SolapamientoUnidadTemporalException',
    construir(SolapamientoUnidadTemporalException),
  ),
  caso(
    'unidadTemporalEnEjecucionException',
    construir(unidadTemporalEnEjecucionException),
  ),
  caso(
    'unidadTemporalFinalizadaException',
    construir(unidadTemporalFinalizadaException),
  ),
  caso(
    'UnidadTemporalNoEncontradaException',
    construir(UnidadTemporalNoEncontradaException),
  ),
  caso(
    'UnidadTemporalNoPerteneceACronogramaException',
    construir(UnidadTemporalNoPerteneceACronogramaException),
  ),
  caso(
    'unidadTemporalUsadaPorUsuariosException',
    construir(unidadTemporalUsadaPorUsuariosException),
  ),
  caso(
    'unidadTemporalUtilizadaPorUsuariosException',
    construir(unidadTemporalUtilizadaPorUsuariosException),
  ),
  caso(
    'UnidadesTemporalesNoContinuasException',
    construir(UnidadesTemporalesNoContinuasException, {
      anterior: tramo,
      siguiente: tramo,
      tipo: 'HUECO',
    }),
  ),
  caso(
    'DatosUsuarioInconsistentesException',
    construir(DatosUsuarioInconsistentesException),
  ),
  caso(
    'DisponibilidadFueraDeRangoException',
    construir(DisponibilidadFueraDeRangoException),
  ),
  caso(
    'FechasInconsistentesException',
    construir(FechasInconsistentesException),
  ),
  caso(
    'SolapamientoConLimiteException',
    construir(SolapamientoConLimiteException, 'dato de prueba'),
  ),
  caso('PausaAdministrativa/PARTICIPANTE_NO_ENCONTRADO', () =>
    PausaAdministrativaException.participanteNoEncontrado(),
  ),
  caso('PausaAdministrativa/SIN_CRONOGRAMA_ASIGNADO', () =>
    PausaAdministrativaException.sinCronogramaAsignado(),
  ),
  caso('PausaAdministrativa/CRONOGRAMA_NO_ACTIVO', () =>
    PausaAdministrativaException.cronogramaNoActivo('Plantilla', 'INACTIVO'),
  ),
  caso('PausaAdministrativa/CRONOGRAMA_SIN_UNIDADES', () =>
    PausaAdministrativaException.cronogramaSinUnidades('Plantilla'),
  ),
  caso('PausaAdministrativa/FECHA_INICIO_FUERA_RANGO', () =>
    PausaAdministrativaException.fechaInicioFueraRango(
      'Plantilla',
      fecha,
      fecha,
    ),
  ),
  caso('PausaAdministrativa/PAUSA_SOLAPADA', () =>
    PausaAdministrativaException.pausaSolapada({
      fechaInicio: fecha,
      fechaFin: fecha,
    }),
  ),
  caso('PausaAdministrativa/FECHAS_PAUSA_INVALIDAS', () =>
    PausaAdministrativaException.fechasPausaInvalidas(),
  ),
  caso('PausaAdministrativa/ERROR_REGISTRO_PAUSA', () =>
    PausaAdministrativaException.errorRegistro(),
  ),
  caso('PausaAdministrativa/ERROR_CONSULTA_CRONOGRAMA_ASIGNADO', () =>
    PausaAdministrativaException.errorConsultaCronogramaAsignado(),
  ),
  caso(
    'respuesta-conversacional',
    () => new RespuestaUsuarioInvalida('FUERA_DE_RANGO', 'valor'),
    '/chat/sesiones/:id_sesion/respuestas',
  ),
  caso(
    'limite-reportes',
    () => new HttpException({ codigo: 'LIMITE_REPORTES' }, 429),
    '/chat/errores-cliente',
  ),
  caso('fallo-desconocido', () => new Error('Error técnico privado')),
];
