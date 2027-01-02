import { Injectable } from '@nestjs/common';
import type { ActorAuditoria } from '../../../../../shared/application/ports/auditoria-administrativa.port';
import { EstadoLogro } from '../../../domain/enums/estado-logro.enum';
import {
  ErrorLogro,
  type CambioLogro,
} from '../../../domain/policies/catalogo-logros.policy';
import {
  CatalogoLogrosRepository,
  type RegistroLogro,
} from '../../../domain/repositories/catalogo-logros.repository';
import { AlmacenamientoBrisaPort } from '../../ports/archivos-brisa.port';
import type { ConsultaLogrosNarrativosPort } from '../../ports/consulta-logros-narrativos.port';

@Injectable()
export class GestionarCatalogoLogrosUseCase implements ConsultaLogrosNarrativosPort {
  constructor(
    private readonly repo: CatalogoLogrosRepository,
    private readonly archivos: AlmacenamientoBrisaPort,
  ) {}

  activos() {
    return this.repo.listar(EstadoLogro.ACTIVO);
  }

  async listar(estado?: EstadoLogro) {
    return Promise.all(
      (await this.repo.listar(estado)).map((fila) => this.vista(fila)),
    );
  }

  async consultar(id: string) {
    const [fila] = await this.repo.consultar(id, false);
    return this.vista(fila);
  }

  async versiones(id: string) {
    return Promise.all(
      (await this.repo.consultar(id, true)).map((fila) => this.vista(fila)),
    );
  }

  async guardar(actor: ActorAuditoria, cambio: CambioLogro, id?: string) {
    if (id && !Object.keys(cambio).length)
      throw new ErrorLogro('SOLICITUD_INVALIDA', 'No se envió ningún cambio.');
    const fila = await this.repo.guardar(actor, cambio, id);
    return this.resumen(fila);
  }

  private resumen({ logro, version }: RegistroLogro) {
    return {
      id_logro_narrativo: logro.datos.idLogro,
      estado_logro: logro.datos.estado,
      version_logro: String(version.datos.version),
    };
  }

  private async vista(fila: RegistroLogro) {
    const v = fila.version.datos;
    return {
      ...this.resumen(fila),
      nombre_logro: v.nombre,
      descripcion_logro: v.descripcion,
      condicion_desbloqueo: v.condicion,
      id_capitulo: v.idCapitulo,
      id_fase_narrativa: v.fase,
      recurso_visual_logro: fila.recurso,
      url: fila.clave ? await this.archivos.url(fila.clave) : null,
      fecha_creacion: fila.logro.datos.fechaCreacion,
      fecha_actualizacion: fila.logro.datos.fechaActualizacion,
      fecha_version: v.fechaCreacion,
      vigente: v.idVersion === fila.logro.datos.idVersionVigente,
    };
  }
}
