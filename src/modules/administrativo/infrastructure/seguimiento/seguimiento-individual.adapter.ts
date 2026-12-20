import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  ConsultaSeguimientoParticipantesPort,
  type AlertaSeguimiento,
  type EstadosParticipanteSeguimiento,
} from '../../../seguimiento/application/ports/consulta-seguimiento-participantes.port';
import type { NivelSeguimiento } from '../../../seguimiento/application/ports/vista-cohorte.port';
import {
  SeguimientoIndividualPort,
  type AlertaM05,
} from '../../application/ports/seguimiento-individual.port';
import type { EstadosIndicadores } from '../../domain/results/seguimiento-individual';
import { NivelProgreso } from '../../domain/enums/nivel-progreso.enum';
import type { EstadoResolucionAlerta } from '../../domain/enums/estado-resolucion-alerta.enum';

function nivel(valor: NivelSeguimiento | null): NivelProgreso | null {
  return valor === 'CONSOLIDADO' ? NivelProgreso.COMPLETADO : valor;
}

/**
 * Escala de `tasa_adherencia` (RF-77): fracción de 0 a 1, la que M-08 valida y
 * filtra (`adherencia_min`/`adherencia_max`). M-05 la guarda en 0–100 con un
 * decimal (`numeric(4,1)`), así que se divide entre 100; el redondeo a 4
 * decimales evita ruido de coma flotante (71.9 / 100 = 0.7190000000000001).
 */
function fraccion(porcentaje: number | null): number | null {
  return porcentaje === null ? null : Number((porcentaje / 100).toFixed(4));
}

function estados(valores: EstadosParticipanteSeguimiento): EstadosIndicadores {
  return {
    tasa_adherencia: valores.ADHERENCIA_GLOBAL ?? null,
    dias_con_registro: valores.USO_DIARIO ?? null,
    tendencia_consumo: valores.TENDENCIA_CONSUMO ?? null,
    nivel_progreso: valores.NIVEL_PROGRESO ?? null,
  };
}

function estadoAlerta(alerta: AlertaSeguimiento): EstadoResolucionAlerta {
  return alerta.estado_senal ?? 'PENDIENTE';
}

function proyectarAlerta(alerta: AlertaSeguimiento): AlertaM05 {
  return {
    id_alerta: alerta.id_alerta,
    tipo_alerta: alerta.tipo_alerta,
    fuente_alerta: alerta.fuente_rf,
    fecha_generacion: new Date(alerta.fecha_alerta).toISOString(),
    estado_resolucion: estadoAlerta(alerta),
  };
}

function proyectarAlertaLote(alerta: AlertaSeguimiento) {
  return {
    id_alerta: alerta.id_alerta,
    tipo_alerta: alerta.tipo_alerta,
    estado_resolucion: estadoAlerta(alerta),
  };
}

@Injectable()
export class SeguimientoIndividualAdapter implements SeguimientoIndividualPort {
  constructor(
    private readonly consulta: ConsultaSeguimientoParticipantesPort,
  ) {}

  async obtenerPerfilSeguimiento(codigo_participante: string) {
    const perfil = await this.consulta.resumen(codigo_participante);
    if (!perfil) return null;
    return {
      codigo_participante,
      indicadores_adherencia: {
        tasa_adherencia: fraccion(perfil.adherencia),
        dias_con_registro: perfil.dias,
      },
      indicadores_progreso: {
        nivel_progreso: nivel(perfil.nivel),
        unidades_completadas: perfil.unidades_cerradas,
      },
      tendencia_consumo: perfil.tendencia ?? ('NO_CALCULADA' as const),
      alertas_activas: perfil.alertas.map(proyectarAlerta),
      fecha_actualizacion: perfil.fecha.toISOString(),
      estados_indicadores: estados(perfil.estados),
    };
  }

  async obtenerAlertasParticipante(
    codigo_participante: string,
    offset: number,
    limite: number,
  ) {
    const pagina = await this.consulta.alertas(
      codigo_participante,
      offset,
      limite,
    );
    if (!pagina) return null;
    return {
      codigo_participante,
      total: pagina.total,
      items: pagina.alertas.map(proyectarAlerta),
    };
  }

  async buscarAlerta(id: string) {
    if (!isUUID(id)) return null;
    const alerta = await this.consulta.alerta(id);
    return alerta
      ? {
          codigo_participante: alerta.codigo_participante,
          alerta: proyectarAlerta(alerta),
        }
      : null;
  }

  async obtenerAlertasActivasLote(codigos: string[]) {
    const alertas = await this.consulta.alertasActivasLote(codigos);
    return alertas.map((alerta) => ({
      codigo_participante: alerta.codigo_participante,
      ...proyectarAlerta(alerta),
    }));
  }

  async obtenerIndicadoresLote(codigos: string[]) {
    const indicadores = await this.consulta.indicadoresLote(codigos);
    return indicadores.map((fila) => ({
      codigo_participante: fila.codigo_participante,
      nivel_progreso: nivel(fila.nivel),
      tasa_adherencia: fraccion(fila.adherencia),
      estados_indicadores: estados(fila.estados),
      alertas_activas: fila.alertas.map(proyectarAlertaLote),
      alertas_cerradas: fila.alertas_cerradas.map(proyectarAlertaLote),
    }));
  }

  async obtenerHistorialCuantitativo(codigo_participante: string) {
    const historial = await this.consulta.historial(codigo_participante);
    if (historial.length === 0) return null;
    return {
      codigo_participante,
      unidades: historial.map((unidad) => ({
        orden_unidad_temporal: unidad.orden_unidad,
        nombre_unidad: unidad.nombre_unidad,
        fecha_inicio_unidad: unidad.inicio,
        fecha_fin_unidad: unidad.fin,
        nivel_progreso: nivel(unidad.nivel),
        tasa_adherencia: fraccion(unidad.adherencia),
        craving_promedio: unidad.craving,
        alertas: unidad.alertas.map((alerta) => ({
          id_alerta: alerta.id_alerta,
          estado_resolucion: estadoAlerta(alerta),
        })),
      })),
    };
  }
}
