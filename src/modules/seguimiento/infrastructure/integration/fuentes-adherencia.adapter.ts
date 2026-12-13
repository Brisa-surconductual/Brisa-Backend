import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ProgramacionSesionesChatPort } from '../../../chat/application/ports/programacion-sesiones-chat.port';
import { CronogramaUbicacionPort } from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import { DatosDiarioSeguimientoException } from '../../../diario/application/exceptions/datos-diario-seguimiento.exception';
import { DatosDiarioSeguimientoPort } from '../../../diario/application/ports/datos-diario-seguimiento.port';
import {
  FuenteDiarioPort,
  ProgresionNarrativaPort,
  SesionesProgramadasPort,
  TasaAperturaPort,
  type MetricasFuenteDiario,
  type ProgramacionSesiones,
} from '../../application/ports/fuentes-adherencia.port';
import type { ValorComponente } from '../../domain/adherencia/adherencia.calculadores';

@Injectable()
export class SesionesProgramadasCronogramaAdapter implements SesionesProgramadasPort {
  constructor(
    private readonly cronograma: CronogramaUbicacionPort,
    private readonly modulos: ModuleRef,
  ) {}

  async obtener(idUsuario: string, ahora: Date): Promise<ProgramacionSesiones> {
    const { unidades } = await this.cronograma.unidadesEfectivasUsuario(
      idUsuario,
      ahora,
    );
    if (unidades.length === 0) return { unidades: [], cierresChat: [] };

    // Chat depende de Administrativo, que ya importa Seguimiento para RF-79.
    const chat = this.modulos.get(ProgramacionSesionesChatPort, {
      strict: false,
    });
    const desde = new Date(
      `${unidades[0].fecha_inicio_efectiva}T00:00:00-05:00`,
    );
    const [publicadas, cierresChat] = await Promise.all([
      chat.unidadesConPublicacion(unidades.map((u) => u.id_unidad_temporal)),
      chat.cierresRegulares(idUsuario, desde, ahora),
    ]);
    const ids = new Set(publicadas);
    return {
      unidades: unidades.map((u) => ({
        id_unidad_temporal: u.id_unidad_temporal,
        inicio: u.fecha_inicio_efectiva,
        fin: u.fecha_fin_efectiva,
        publicada: ids.has(u.id_unidad_temporal),
      })),
      cierresChat,
    };
  }
}

@Injectable()
export class FuenteDiarioRf51Adapter implements FuenteDiarioPort {
  constructor(private readonly modulos: ModuleRef) {}

  async metricasActividad(
    idUsuario: string,
    desde: string,
    hasta: string,
  ): Promise<MetricasFuenteDiario> {
    // El puerto exportado de M-02 aplica consentimiento y auditoría de RF-51.
    const diario = this.modulos.get(DatosDiarioSeguimientoPort, {
      strict: false,
    });
    try {
      const { metricas_actividad: datos } = await diario.consultar({
        id_usuario: idUsuario,
        periodo_inicio: desde,
        periodo_fin: hasta,
        categorias_solicitadas: ['METRICAS_ACTIVIDAD'],
      });
      if (
        !datos ||
        datos.estado === 'NO_DISPONIBLES' ||
        (datos.entradas_sin_reflejo_en_metricas ?? 0) > 0
      ) {
        return { estado: 'DESACTUALIZADO' };
      }
      return { estado: 'DISPONIBLE', metricas: datos.metricas_semanales };
    } catch (error) {
      if (
        error instanceof DatosDiarioSeguimientoException &&
        error.codigo === 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'
      ) {
        return { estado: 'ACCESO_DENEGADO' };
      }
      return { estado: 'DESACTUALIZADO' };
    }
  }
}

@Injectable()
export class ProgresionNarrativaNoDisponibleAdapter implements ProgresionNarrativaPort {
  obtener(): Promise<ValorComponente> {
    return Promise.resolve({ valor: null, causa: 'FUENTE_NO_DISPONIBLE' });
  }
}

@Injectable()
export class TasaAperturaNoDisponibleAdapter implements TasaAperturaPort {
  obtener(): Promise<ValorComponente> {
    return Promise.resolve({ valor: null, causa: 'FUENTE_NO_DISPONIBLE' });
  }
}
