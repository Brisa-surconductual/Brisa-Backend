import type { Prisma } from '@prisma/client';
import type {
  AlmacenamientoBrisaPort,
  ValidarArchivosBrisaPort,
} from '../../application/ports/archivos-brisa.port';
import { validarVersionRecurso } from '../../application/services/validar-version-recurso';
import type { Objetos } from '../../domain/policies/recursos-brisa.policy';
import { TipoRecursoBrisa as Tipo } from '../../domain/enums/tipo-recurso-brisa.enum';
import {
  ErrorLogro,
  recursoInvalido,
} from '../../domain/policies/catalogo-logros.policy';
import { ErrorRecurso } from '../../domain/policies/recursos-brisa.policy';

/** Las versiones previas siguen disponibles aunque Diseño publique otra imagen. */
export async function versionImagenLogro(
  tx: Prisma.TransactionClient,
  recurso: string,
  fijada: string | null,
  archivos: AlmacenamientoBrisaPort,
  validar: ValidarArchivosBrisaPort,
) {
  const [imagen] = await tx.$queryRaw<
    {
      id_version: string;
      tipo: Tipo;
      clave_objeto: string;
      variantes: Objetos;
      peso_kb: number;
      texto_alternativo: string | null;
    }[]
  >`
    SELECT v.id_version, r.tipo::text, v.clave_objeto, v.variantes, v.peso_kb, v.texto_alternativo
    FROM gamificacion.recurso r JOIN gamificacion.recurso_version v USING(id_recurso)
    WHERE r.id_recurso = ${recurso}::uuid AND r.estado = 'PUBLICADO'
      AND v.id_version = COALESCE(${fijada}::uuid, r.id_version_publicada)
      AND v.fecha_publicacion IS NOT NULL`;
  if (
    !imagen ||
    imagen.tipo === Tipo.IMAGEN_FIJA_NOTIFICACION ||
    !(
      imagen.variantes?.formato === 'image/svg+xml' ||
      (imagen.tipo === Tipo.ESCENARIO &&
        imagen.variantes?.formato === 'image/webp')
    )
  )
    throw new ErrorLogro('NO_PROCESABLE', recursoInvalido);
  try {
    await validarVersionRecurso(archivos, validar, imagen.tipo, {
      clave: imagen.clave_objeto,
      texto: imagen.texto_alternativo,
      pesoKb: imagen.peso_kb,
      variantes: imagen.variantes,
    });
  } catch (error) {
    if (!(error instanceof ErrorRecurso)) throw error;
    throw new ErrorLogro('NO_PROCESABLE', recursoInvalido);
  }
  return imagen.id_version;
}
