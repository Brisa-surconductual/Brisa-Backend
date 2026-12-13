import { NIVELES_PROGRESO } from '../../enums/nivel-progreso.enum';
import type { EvolucionTemporal } from '../../results/evolucion-temporal';
import { conteo } from '../../value-objects/conteo-agregado.vo';
import { fechaAgregado } from '../../value-objects/fecha-agregado.vo';
import { esObjeto } from '../../value-objects/objeto-plano.vo';
import { tasaAgregada } from '../../value-objects/tasa-agregada.vo';

type ConteosAlertas = { INACTIVIDAD: number; CRAVING_ELEVADO: number };

interface PuntoConsolidado {
  adherencia: number | null;
  progreso: Record<string, number>;
  craving: number | null;
  alertasPendientes?: ConteosAlertas;
  alertasGeneradas?: ConteosAlertas;
}

const MENSAJE_UNIDADES_INSUFICIENTES =
  'La cohorte activa aún no cuenta con suficientes unidades temporales transcurridas para mostrar una evolución. La vista estará disponible a partir de la segunda unidad temporal del programa.';

function distribucion(valor: unknown): Record<string, number> | null {
  if (valor === null) return {};
  if (!esObjeto(valor)) return null;

  const resultado: Record<string, number> = {};
  for (const nivel of NIVELES_PROGRESO) {
    const valorNivel = valor[nivel];
    if (valorNivel === undefined || valorNivel === null) continue;
    const total = conteo(valorNivel);
    if (total === null) return null;
    resultado[nivel] = total;
  }
  return resultado;
}

function proyectarAlertas(alertas: unknown): ConteosAlertas | undefined {
  if (!esObjeto(alertas)) return undefined;
  const inactividad = conteo(alertas.INACTIVIDAD);
  const craving = conteo(alertas.CRAVING_ELEVADO);
  if (inactividad === null || craving === null) return undefined;
  return { INACTIVIDAD: inactividad, CRAVING_ELEVADO: craving };
}

function proyectarPunto(
  fila: Record<string, unknown>,
): PuntoConsolidado | null {
  const adherencia = tasaAgregada(fila.adherencia_promedio);
  const craving = tasaAgregada(fila.craving_promedio);
  const progreso = distribucion(fila.nivel_progreso_distribucion);
  if (
    (adherencia === null && fila.adherencia_promedio !== null) ||
    (craving === null && fila.craving_promedio !== null) ||
    progreso === null
  )
    return null;

  return {
    adherencia,
    progreso,
    craving,
    alertasPendientes: proyectarAlertas(fila.alertas_pendientes),
    alertasGeneradas: proyectarAlertas(fila.alertas_generadas),
  };
}

/**
 * Construye las series de la cohorte sobre el catálogo de unidades temporales,
 * rellenando con vacíos las unidades sin datos (RF-141). Devuelve `null` si el
 * agregado externo no cumple el contrato.
 */
export function construirEvolucionTemporal(
  idCohorte: string,
  catalogo: readonly string[],
  datos: unknown,
  filtros?: EvolucionTemporal['filtros_aplicados'],
): EvolucionTemporal | null {
  if (!esObjeto(datos) || !Array.isArray(datos.indicadores)) return null;
  const fecha = fechaAgregado(datos.fecha_actualizacion);
  if (!fecha) return null;

  const ultima = datos.id_ultima_unidad_transcurrida;
  const indiceUltima =
    typeof ultima === 'string' ? catalogo.indexOf(ultima) : -1;
  if (ultima !== null && indiceUltima < 0) return null;

  const unidades = catalogo.slice(0, indiceUltima + 1);
  const permitidas = new Set(unidades);
  const puntos = new Map<string, PuntoConsolidado>();
  const filas: unknown[] = datos.indicadores;
  for (const fila of filas) {
    if (!esObjeto(fila) || typeof fila.id_unidad_temporal !== 'string')
      return null;
    const id = fila.id_unidad_temporal;
    if (!permitidas.has(id) || puntos.has(id)) return null;
    const punto = proyectarPunto(fila);
    if (punto === null) return null;
    puntos.set(id, punto);
  }

  const seleccion =
    filtros?.incluir_historicas === false ? unidades.slice(-1) : unidades;
  const resultado = {
    fecha_actualizacion: fecha,
    id_ultima_unidad_transcurrida: typeof ultima === 'string' ? ultima : null,
    indicadores: [] as NonNullable<EvolucionTemporal['datos']>['indicadores'],
  };
  const respuesta: EvolucionTemporal = {
    id_cohorte: idCohorte,
    estado: 'ACTUALIZADO',
    datos: resultado,
    serie_unidades_temporales: seleccion,
    serie_adherencia_promedio: [],
    serie_nivel_progreso_distribucion: [],
    serie_craving_promedio: [],
    unidades_con_datos_insuficientes: [],
    fecha_actualizacion: fecha,
    ...(filtros && { filtros_aplicados: filtros }),
  };
  for (const id of seleccion) {
    const {
      adherencia,
      progreso,
      craving,
      alertasPendientes,
      alertasGeneradas,
    } = puntos.get(id) ?? {
      adherencia: null,
      progreso: {},
      craving: null,
    };
    respuesta.serie_adherencia_promedio.push(adherencia);
    respuesta.serie_nivel_progreso_distribucion.push(progreso);
    respuesta.serie_craving_promedio.push(craving);
    resultado.indicadores.push({
      id_unidad_temporal: id,
      adherencia_promedio: adherencia,
      nivel_progreso_distribucion: progreso,
      craving_promedio: craving,
      ...(alertasPendientes && { alertas_pendientes: alertasPendientes }),
      ...(alertasGeneradas && { alertas_generadas: alertasGeneradas }),
    });
    if (
      adherencia === null &&
      craving === null &&
      Object.keys(progreso).length === 0
    ) {
      respuesta.unidades_con_datos_insuficientes.push(id);
    }
  }
  if (unidades.length < 2) respuesta.mensaje = MENSAJE_UNIDADES_INSUFICIENTES;
  return respuesta;
}
