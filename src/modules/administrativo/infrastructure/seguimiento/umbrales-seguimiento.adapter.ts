import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ACTUALIZAR_PARAMETRO_SEGUIMIENTO,
  LISTAR_PARAMETROS_SEGUIMIENTO,
  OBTENER_PARAMETRO_SEGUIMIENTO,
  type SolicitudesParametrosSeguimiento,
} from '../../../seguimiento/application/ports/solicitudes-parametros-seguimiento';
import { ParametroSeguimientoError } from '../../../seguimiento/domain/exceptions/parametro-seguimiento.error';
import type {
  ParametroSeguimiento,
  ValorParametro,
} from '../../../seguimiento/domain/parametros-seguimiento';
import {
  RechazoConfiguracionError,
  type ActorConfiguracion,
} from '../../application/ports/rechazo-configuracion';
import {
  UmbralesSeguimientoPort,
  type UmbralVigente,
} from '../../application/ports/umbrales-seguimiento.port';
import type { ValorConfiguracion } from '../../domain/results/valor-configuracion';

function paraSeguimiento(tipo: string, valor: unknown): unknown {
  if (tipo !== 'CLASIFICACION_PROGRESO' || !Array.isArray(valor)) return valor;
  return valor.map((rango: unknown) =>
    rango !== null &&
    typeof rango === 'object' &&
    'nivel' in rango &&
    rango.nivel === 'COMPLETADO'
      ? { ...rango, nivel: 'CONSOLIDADO' }
      : rango,
  );
}

function paraAdministrativo(valor: ValorParametro): ValorConfiguracion {
  if (!Array.isArray(valor)) return valor;
  return valor.map((rango) => ({
    ...rango,
    nivel: rango.nivel === 'CONSOLIDADO' ? 'COMPLETADO' : rango.nivel,
  }));
}

function presentar(parametro: ParametroSeguimiento): UmbralVigente {
  const unidades: Record<string, string> = {
    días: 'dias',
    proporción: 'proporcion',
    categoría: 'categoria',
  };

  return {
    tipo_umbral: parametro.tipo_parametro,
    valor: paraAdministrativo(parametro.valor),
    unidad_medida: unidades[parametro.unidad_medida] ?? parametro.unidad_medida,
    fecha_actualizacion: parametro.fecha_actualizacion.toISOString(),
  };
}

@Injectable()
export class UmbralesSeguimientoAdapter implements UmbralesSeguimientoPort {
  constructor(@Optional() private readonly eventos?: EventEmitter2) {}

  async listarUmbrales(): Promise<UmbralVigente[]> {
    return (await this.solicitar(LISTAR_PARAMETROS_SEGUIMIENTO)).map(presentar);
  }

  async obtenerUmbral(tipo: string): Promise<UmbralVigente | null> {
    const parametro = await this.solicitar(OBTENER_PARAMETRO_SEGUIMIENTO, tipo);
    return parametro && presentar(parametro);
  }

  async actualizarUmbral(
    tipo: string,
    valorNuevo: unknown,
    valorAnteriorEsperado: unknown,
    actor: ActorConfiguracion,
  ) {
    try {
      const resultado = await this.solicitar(
        ACTUALIZAR_PARAMETRO_SEGUIMIENTO,
        tipo,
        paraSeguimiento(tipo, valorNuevo),
        paraSeguimiento(tipo, valorAnteriorEsperado),
        actor.id_usuario_administrativo,
      );
      const vigente = presentar(resultado);
      return {
        valor_anterior: paraAdministrativo(resultado.valor_anterior),
        valor_vigente: vigente.valor,
        fecha_actualizacion: vigente.fecha_actualizacion,
        unidad_medida: vigente.unidad_medida,
        cambio_aplicado: resultado.cambio_aplicado,
      };
    } catch (error) {
      if (error instanceof ParametroSeguimientoError) {
        throw new RechazoConfiguracionError(
          error.tipo,
          error.codigo,
          error.message,
        ).conCausa(error);
      }
      throw error;
    }
  }

  private async solicitar<T extends keyof SolicitudesParametrosSeguimiento>(
    topico: T,
    ...argumentos: SolicitudesParametrosSeguimiento[T]['argumentos']
  ): Promise<SolicitudesParametrosSeguimiento[T]['respuesta']> {
    if (this.eventos?.listenerCount(topico) !== 1) {
      throw new Error(
        'La solicitud de parámetros requiere un consumidor de Seguimiento.',
      );
    }
    const [respuesta] = (await this.eventos.emitAsync(
      topico,
      ...argumentos,
    )) as [SolicitudesParametrosSeguimiento[T]['respuesta']];
    return respuesta;
  }
}
