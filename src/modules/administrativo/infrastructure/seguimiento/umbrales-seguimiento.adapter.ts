import { Injectable } from '@nestjs/common';
import { ActualizarParametroSeguimientoUseCase } from '../../../seguimiento/application/use-cases/actualizar-parametro-seguimiento.use-case';
import { ConsultarParametrosSeguimientoUseCase } from '../../../seguimiento/application/use-cases/consultar-parametros-seguimiento.use-case';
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
  constructor(
    private readonly consultar: ConsultarParametrosSeguimientoUseCase,
    private readonly actualizar: ActualizarParametroSeguimientoUseCase,
  ) {}

  async listarUmbrales(): Promise<UmbralVigente[]> {
    return (await this.consultar.listar()).map(presentar);
  }

  async obtenerUmbral(tipo: string): Promise<UmbralVigente | null> {
    const parametro = await this.consultar.obtener(tipo);
    return parametro && presentar(parametro);
  }

  async actualizarUmbral(
    tipo: string,
    valorNuevo: unknown,
    valorAnteriorEsperado: unknown,
    actor: ActorConfiguracion,
  ) {
    try {
      const resultado = await this.actualizar.execute(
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
}
