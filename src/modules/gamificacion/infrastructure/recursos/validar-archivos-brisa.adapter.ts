import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import {
  ValidarArchivosBrisaPort,
  type ArchivosValidados,
} from '../../application/ports/archivos-brisa.port';
import { TipoRecursoBrisa as Tipo } from '../../domain/enums/tipo-recurso-brisa.enum';
import {
  type Archivo,
  type Archivos,
  ErrorRecurso,
  errorIcono,
  errorFormato,
  errorPeso,
  limiteKb,
} from '../../domain/policies/recursos-brisa.policy';
import { validarSvg } from './validar-svg-brisa';

const PNG = 'image/png';
const SVG = 'image/svg+xml';
const WEBP = 'image/webp';
const invalido = () =>
  new ErrorRecurso(422, 'La imagen está dañada o no es válida.');

@Injectable()
export class ValidarArchivosBrisaAdapter implements ValidarArchivosBrisaPort {
  async validar(tipo: Tipo, archivos: Archivos): Promise<ArchivosValidados> {
    if (tipo === Tipo.IMAGEN_FIJA_NOTIFICACION) return this.iconos(archivos);
    const archivo = archivos.archivo;
    if (!archivo || Object.keys(archivos).length !== 1)
      throw new ErrorRecurso(400, 'Se requiere un único archivo.');
    const mime = archivo.mimetype;
    if (mime !== SVG && !(tipo === Tipo.ESCENARIO && mime === WEBP))
      throw errorFormato();
    const pesoKb = this.peso(tipo, archivo);
    if (mime === SVG)
      return {
        principal: archivo,
        variantes: {},
        pesoKb,
        lienzo: validarSvg(archivo.buffer),
      };

    const { imagen, meta } = await this.decodificar(archivo, 'webp');
    if (meta.hasAlpha)
      throw new ErrorRecurso(422, 'El fondo WebP debe ser opaco.');
    await this.comprobarPixeles(imagen);
    return { principal: archivo, variantes: {}, pesoKb };
  }

  private peso(tipo: Tipo, archivo: Archivo): number {
    const bytes = archivo.buffer.length;
    if (!bytes) throw invalido();
    if (bytes > limiteKb(tipo, archivo.mimetype) * 1024) throw errorPeso();
    return Math.ceil(bytes / 1024);
  }

  private async decodificar(archivo: Archivo, formato: 'png' | 'webp') {
    const imagen = sharp(archivo.buffer, {
      limitInputPixels: 4096 * 4096,
      failOn: 'warning',
    });
    const meta = await imagen.metadata().catch(() => {
      throw errorFormato();
    });
    if (meta.format !== formato) throw errorFormato();
    if ((meta.pages ?? 1) !== 1) throw invalido();
    return { imagen, meta };
  }

  private comprobarPixeles(imagen: sharp.Sharp) {
    return imagen
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer()
      .catch(() => {
        throw invalido();
      });
  }

  private async iconos(archivos: Archivos): Promise<ArchivosValidados> {
    const variantes: Record<string, Archivo> = {};
    let pesoKb = 0;
    for (const [campo, archivo] of Object.entries(archivos)) {
      if (archivo.mimetype !== PNG) throw errorFormato();
      pesoKb = Math.max(
        pesoKb,
        this.peso(Tipo.IMAGEN_FIJA_NOTIFICACION, archivo),
      );
      const { imagen, meta } = await this.decodificar(archivo, 'png');
      if (!meta.width || meta.width !== meta.height || meta.width > 512)
        throw errorIcono();
      const clave = campo === 'archivo' ? 'icono_' + meta.width : campo;
      if (
        variantes[clave] ||
        (clave !== 'badge' &&
          (clave !== 'icono_' + meta.width || ![192, 512].includes(meta.width)))
      )
        throw errorIcono();
      const pixeles = await this.comprobarPixeles(imagen);
      if (clave === 'badge') this.monocromo(pixeles);
      variantes[clave] = archivo;
    }
    if (!variantes.icono_192 || !variantes.icono_512 || !variantes.badge)
      throw errorIcono();
    return { principal: variantes.icono_192, variantes, pesoKb };
  }

  private monocromo(pixeles: Buffer): void {
    let color: number | undefined;
    for (let i = 0; i < pixeles.length; i += 4) {
      if (!pixeles[i + 3]) continue;
      const actual = pixeles.readUIntBE(i, 3);
      if (color !== undefined && color !== actual) throw errorIcono();
      color = actual;
    }
    if (color === undefined) throw errorIcono();
  }
}
