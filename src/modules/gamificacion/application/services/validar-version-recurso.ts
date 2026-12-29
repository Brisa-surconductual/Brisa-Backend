import { TipoRecursoBrisa as Tipo } from '../../domain/enums/tipo-recurso-brisa.enum';
import {
  comprobarPublicacion,
  ErrorRecurso,
  errorGuardar,
  type Archivos,
} from '../../domain/policies/recursos-brisa.policy';
import type { VersionPieza } from '../../domain/repositories/recursos-brisa.repository';
import type {
  AlmacenamientoBrisaPort,
  ValidarArchivosBrisaPort,
} from '../ports/archivos-brisa.port';

/** Verifica los bytes almacenados y su correspondencia con los metadatos publicados. */
export async function validarVersionRecurso(
  almacenamiento: AlmacenamientoBrisaPort,
  validador: ValidarArchivosBrisaPort,
  tipo: Tipo,
  v: Pick<VersionPieza, 'texto' | 'pesoKb' | 'variantes' | 'clave'>,
) {
  comprobarPublicacion(tipo, v.texto, v.pesoKb, v.variantes);
  try {
    const archivos: Archivos =
      tipo === Tipo.IMAGEN_FIJA_NOTIFICACION
        ? {
            icono_192: await almacenamiento.leer(v.variantes.icono_192),
            icono_512: await almacenamiento.leer(v.variantes.icono_512),
            badge: await almacenamiento.leer(v.variantes.badge),
          }
        : { archivo: await almacenamiento.leer(v.clave) };
    const resultado = await validador.validar(tipo, archivos);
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
