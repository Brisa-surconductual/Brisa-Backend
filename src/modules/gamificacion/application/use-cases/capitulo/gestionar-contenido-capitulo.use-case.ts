import { UnidadesConHistoriaPort } from '../../../../cronograma/application/ports/unidades-con-historia.port';
import { consultarCronograma } from '../../services/consultar-cronograma';
import { Injectable } from '@nestjs/common';
import type { ActorAuditoria } from '../../../../../shared/application/ports/auditoria-administrativa.port';
import type { EtapaBrisa } from '../../../domain/enums/etapa-brisa.enum';
import { TipoRecursoBrisa as Tipo } from '../../../domain/enums/tipo-recurso-brisa.enum';
import { ReglaGamificacionException } from '../../../domain/exceptions/regla-gamificacion.exception';
import {
  exigirUnidad,
  validarTexto,
  type Semana,
} from '../../../domain/policies/contenido-capitulo.policy';
import {
  ContenidoCapituloRepository,
  type VersionSemana,
} from '../../../domain/repositories/contenido-capitulo.repository';
import { GestionarRecursosBrisaUseCase } from '../recursos/gestionar-recursos-brisa.use-case';

function respuesta(fila: VersionSemana) {
  return {
    estado_capitulo: fila.estado,
    version_contenido: String(fila.version),
  };
}

@Injectable()
export class GestionarContenidoCapituloUseCase {
  constructor(
    private readonly cronograma: UnidadesConHistoriaPort,
    private readonly repo: ContenidoCapituloRepository,
    private readonly recursos: GestionarRecursosBrisaUseCase,
  ) {}

  async opciones(unidad?: string, etapa?: EtapaBrisa) {
    const unidades = await consultarCronograma(() =>
      this.cronograma.listarUnidadesHistoria(),
    );
    const seleccion = unidad?.toLowerCase() ?? null;
    if (seleccion && !unidades.some((u) => u.id_unidad_temporal === seleccion))
      throw new ReglaGamificacionException(
        'UNIDAD_SIN_HISTORIA',
        'La unidad temporal no está marcada con historia.',
      );
    const [brisa, accesorios, escenarios] = await Promise.all([
      etapa ? this.recursos.identidad(etapa) : null,
      this.recursos.listar(Tipo.ACCESORIO, false),
      this.recursos.listar(Tipo.ESCENARIO, false),
    ]);
    return {
      unidades,
      id_unidad_temporal: seleccion,
      brisa,
      accesorios,
      escenarios,
    };
  }

  async consultar(id: string) {
    const fila = await this.repo.consultar(id);
    if (!fila) return null;
    const s = fila.semana;
    return {
      ...respuesta(fila),
      id_unidad_temporal: s.unidad,
      titulo_capitulo: s.titulo,
      texto_historia: s.textoHistoria,
      mensaje_terapeutico_ligero: s.mensajeTerapeutico,
      id_etapa_brisa: s.etapa,
      expresion_brisa: s.expresion,
      accesorios_brisa: s.accesorios,
      id_escenario: s.escenario,
    };
  }

  async guardar(id: string, semana: Semana, actor: ActorAuditoria) {
    exigirUnidad(semana.unidad);
    validarTexto(semana);
    return respuesta(await this.repo.guardar(id, semana, actor));
  }

  async publicar(id: string, actor: ActorAuditoria) {
    return respuesta(await this.repo.publicar(id, actor));
  }

  async inactivar(id: string, actor: ActorAuditoria) {
    return respuesta(await this.repo.inactivar(id, actor));
  }
}
