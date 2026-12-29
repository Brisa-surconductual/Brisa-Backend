import { Injectable } from '@nestjs/common';
import type { ActorAuditoria } from '../../../../../shared/application/ports/auditoria-administrativa.port';
import type {
  ContextoMapeo,
  PropuestaMapeo,
} from '../../../domain/policies/mapeo-narrativo.policy';
import { MapeoNarrativoRepository } from '../../../domain/repositories/mapeo-narrativo.repository';

function presentar(contexto: ContextoMapeo, cronograma?: string) {
  const unidades = contexto.unidades.filter(
    (u) => u.tiene_historia && (!cronograma || u.id_cronograma === cronograma),
  );
  const porUnidad = new Map(contexto.actuales.map((v) => [v.unidad, v]));
  const capitulos = new Map<
    string,
    {
      id_capitulo_narrativo: string;
      id_fase: string;
      orden_capitulo: number;
      id_etapa_brisa: string | null;
    }
  >();
  for (const p of contexto.posiciones) {
    if (!capitulos.has(p.id))
      capitulos.set(p.id, {
        id_capitulo_narrativo: p.id,
        id_fase: p.codigoFase,
        orden_capitulo: p.orden,
        id_etapa_brisa: p.vivida ? null : p.etapa,
      });
  }
  const opciones = unidades.map(
    ({ id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad }) => ({
      id_unidad_temporal,
      id_cronograma,
      nombre_unidad,
      orden_unidad,
    }),
  );
  const filas = opciones.flatMap((unidad) => {
    const v = porUnidad.get(unidad.id_unidad_temporal);
    return v ? [{ unidad, v }] : [];
  });
  return {
    mapeos: filas.map(({ v }) => ({
      id_unidad_temporal: v.unidad,
      id_capitulo_narrativo: v.capitulo,
      orden_ejecucion: v.orden,
      estado_mapeo: v.estado,
    })),
    secuencia: filas.map(({ unidad, v }) => ({
      ...unidad,
      ...capitulos.get(v.capitulo),
      estado_mapeo: v.estado,
    })),
    unidades: opciones,
    capitulos: [...capitulos.values()],
  };
}

@Injectable()
export class GestionarMapeoNarrativoUseCase {
  constructor(private readonly repo: MapeoNarrativoRepository) {}

  async consultar(cronograma?: string) {
    return presentar(await this.repo.consultar(), cronograma);
  }

  async previsualizar(propuesta: PropuestaMapeo) {
    return presentar(await this.repo.aplicar(propuesta), propuesta.cronograma);
  }

  async guardar(propuesta: PropuestaMapeo, actor: ActorAuditoria) {
    return presentar(
      await this.repo.aplicar(propuesta, actor),
      propuesta.cronograma,
    );
  }
}
