import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ActorAuditoria } from '../../../../../shared/application/ports/auditoria-administrativa.port';
import { TipoRecursoBrisa as Tipo } from '../../../domain/enums/tipo-recurso-brisa.enum';
import type { EtapaBrisa } from '../../../domain/enums/etapa-brisa.enum';
import {
  ErrorRecurso,
  errorGuardar,
  comprobarPublicacion,
  validarPieza,
  type Archivos,
  type Objetos,
  type Pieza,
} from '../../../domain/policies/recursos-brisa.policy';
import {
  RecursosBrisaRepository,
  type CambioPieza,
  type RecursoBrisa,
} from '../../../domain/repositories/recursos-brisa.repository';
import {
  AlmacenamientoBrisaPort,
  ValidarArchivosBrisaPort,
} from '../../ports/archivos-brisa.port';

@Injectable()
export class GestionarRecursosBrisaUseCase {
  private readonly logger = new Logger(GestionarRecursosBrisaUseCase.name);
  constructor(
    private readonly repo: RecursosBrisaRepository,
    private readonly validar: ValidarArchivosBrisaPort,
    private readonly archivos: AlmacenamientoBrisaPort,
  ) {}

  async cargar(actor: ActorAuditoria, pieza: Pieza, entrada: Archivos) {
    validarPieza(pieza);
    const carga = await this.validar.validar(pieza.tipo, entrada);
    const formato = carga.principal.mimetype;
    const extension =
      formato === 'image/png'
        ? 'png'
        : formato === 'image/webp'
          ? 'webp'
          : 'svg';
    const variantes: Objetos = { formato };
    if (carga.lienzo) variantes.viewBox = carga.lienzo;
    const subidas: string[] = [];
    const guardar = async (archivo: typeof carga.principal) => {
      const clave = 'brisa/recursos/' + randomUUID() + '.' + extension;
      await this.archivos.guardar(clave, archivo);
      subidas.push(clave);
      return clave;
    };

    try {
      for (const [nombre, archivo] of Object.entries(carga.variantes))
        variantes[nombre] = await guardar(archivo);
      const clave = variantes.icono_192 ?? (await guardar(carga.principal));
      const url = await this.archivos.url(clave);
      const recurso = await this.repo.crearVersion(
        actor,
        pieza,
        clave,
        variantes,
        carga.pesoKb,
      );
      return {
        id_recurso: recurso.id,
        estado_recurso: 'BORRADOR',
        version_recurso: String(recurso.version!.numero),
        peso_kb: carga.pesoKb,
        url,
      };
    } catch (error) {
      const resultados = await Promise.allSettled(
        subidas.map((clave) => this.archivos.eliminar(clave)),
      );
      if (resultados.some((r) => r.status === 'rejected'))
        this.logger.warn('Quedaron objetos de una carga de Brisa por limpiar.');
      if (error instanceof ErrorRecurso) throw error;
      throw errorGuardar();
    }
  }

  async cambiar(
    actor: ActorAuditoria,
    id: string,
    accion: CambioPieza,
    version?: number,
  ) {
    if (accion !== 'ARCHIVAR') {
      const candidatas = await this.repo.versiones(id);
      const candidata = candidatas.find(
        (r) => version === undefined || r.version?.numero === version,
      );
      if (!candidata?.version)
        throw new ErrorRecurso(404, 'No existe la versión solicitada.');
      await this.validarVersion(candidata);
      // Fijar el número validado si otra carga llega antes de la transacción.
      version = candidata.version.numero;
    }
    const recurso = await this.repo.cambiar(actor, id, accion, version);
    return {
      id_recurso: recurso.id,
      estado_recurso: recurso.estado,
      version_recurso: recurso.version ? String(recurso.version.numero) : null,
    };
  }

  private async validarVersion(recurso: RecursoBrisa) {
    const v = recurso.version!;
    comprobarPublicacion(recurso.tipo, v.texto, v.pesoKb, v.variantes);
    try {
      const archivos: Archivos =
        recurso.tipo === Tipo.IMAGEN_FIJA_NOTIFICACION
          ? {
              icono_192: await this.archivos.leer(v.variantes.icono_192),
              icono_512: await this.archivos.leer(v.variantes.icono_512),
              badge: await this.archivos.leer(v.variantes.badge),
            }
          : { archivo: await this.archivos.leer(v.clave) };
      const resultado = await this.validar.validar(recurso.tipo, archivos);
      if (
        resultado.pesoKb !== v.pesoKb ||
        resultado.lienzo !== v.variantes.viewBox ||
        resultado.principal.mimetype !== v.variantes.formato ||
        (archivos.icono_192 && v.clave !== v.variantes.icono_192)
      )
        throw new ErrorRecurso(
          422,
          'El archivo almacenado no coincide con la versión registrada.',
        );
    } catch (error) {
      if (error instanceof ErrorRecurso) throw error;
      throw errorGuardar();
    }
  }

  async listar(tipo: Tipo | undefined, diseno: boolean) {
    return Promise.all(
      (await this.repo.listar(tipo, diseno)).map((r) => this.vista(r)),
    );
  }

  async versiones(id: string) {
    return Promise.all(
      (await this.repo.versiones(id)).map((r) => this.vista(r)),
    );
  }

  async identidad(etapa?: EtapaBrisa) {
    const tipo = etapa ? Tipo.IMAGEN_ETAPA : Tipo.IMAGEN_FIJA_NOTIFICACION;
    const [recurso] = await this.repo.listar(tipo, false, etapa);
    if (recurso) return this.vista(recurso);
    const origen =
      process.env.PWA_ORIGINS?.split(',')[0]?.trim().replace(/\/$/, '') ?? '';
    const logo = origen + '/pwa-192x192.png';
    if (etapa)
      this.logger.warn(
        'RF-109: falta la imagen publicada de la etapa ' + etapa,
      );
    return {
      tipo_recurso: tipo,
      id_etapa: etapa ?? null,
      url: logo,
      texto_alternativo: 'Logo de Brisa',
      respaldo: true,
      variantes: etapa
        ? {}
        : {
            icono_192: logo,
            icono_512: origen + '/pwa-512x512.png',
            badge: null,
          },
    };
  }

  private async vista(recurso: RecursoBrisa) {
    const v = recurso.version;
    const url = v ? await this.archivos.url(v.clave) : null;
    const variantes: Objetos = {};
    if (v && recurso.tipo === Tipo.IMAGEN_FIJA_NOTIFICACION) {
      variantes.icono_192 = url!;
      variantes.icono_512 = await this.archivos.url(v.variantes.icono_512);
      variantes.badge = await this.archivos.url(v.variantes.badge);
    }
    return {
      id_recurso: recurso.id,
      tipo_recurso: recurso.tipo,
      nombre: recurso.nombre,
      uso_sugerido: recurso.uso,
      orden: recurso.orden,
      id_etapa: recurso.etapa,
      expresion: recurso.expresion,
      estado_recurso: recurso.estado,
      version_recurso: v ? String(v.numero) : null,
      peso_kb: v?.pesoKb ?? null,
      url,
      texto_alternativo: v?.texto ?? null,
      variantes,
      viewBox: v?.variantes.viewBox ?? null,
    };
  }
}
