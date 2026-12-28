import { TipoRecursoBrisa as Tipo } from '../enums/tipo-recurso-brisa.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';

export interface Pieza {
  tipo: Tipo;
  etapa: EtapaBrisa | null;
  expresion: ExpresionBrisa | null;
  id?: string;
  nombre?: string;
  texto: string | null;
}

export interface Archivo {
  buffer: Buffer;
  mimetype: string;
}

export type Archivos = Partial<
  Record<'archivo' | 'icono_192' | 'icono_512' | 'badge', Archivo>
>;
export type Objetos = Record<string, string>;

export class ErrorRecurso extends Error {
  constructor(
    readonly estado: 400 | 403 | 404 | 409 | 415 | 422 | 500,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export const errorFormato = () =>
  new ErrorRecurso(415, 'El formato no corresponde al tipo de recurso.');
export const errorIcono = () =>
  new ErrorRecurso(
    422,
    'Faltan las medidas del ícono de notificación o el badge monocromo.',
  );
export const errorGuardar = () =>
  new ErrorRecurso(
    500,
    'No fue posible guardar el recurso de Brisa en este momento.',
  );
export const errorPeso = () =>
  new ErrorRecurso(422, 'El recurso supera el peso máximo permitido.');

export function validarPieza(p: Pieza): void {
  const dinamico = p.tipo === Tipo.RECURSO_DINAMICO_M06;
  if (
    (dinamico || p.tipo === Tipo.IMAGEN_ETAPA) !== !!p.etapa ||
    dinamico !== !!p.expresion
  )
    throw new ErrorRecurso(
      400,
      'La etapa y la expresión deben corresponder al tipo de recurso.',
    );
  if (p.tipo === Tipo.ACCESORIO && !p.id)
    throw new ErrorRecurso(
      400,
      'Seleccione el accesorio del catálogo por id_recurso.',
    );
  if (p.tipo === Tipo.ESCENARIO && !p.id && !p.nombre)
    throw new ErrorRecurso(400, 'Indique el nombre del escenario.');
  if (p.tipo === Tipo.ACCESORIO && p.nombre)
    throw new ErrorRecurso(
      400,
      'El nombre del accesorio se toma del catálogo.',
    );
}

export function limiteKb(tipo: Tipo, mime: string): number {
  return tipo === Tipo.RECURSO_DINAMICO_M06 || mime === 'image/webp'
    ? 300
    : 100;
}

export function comprobarPublicacion(
  tipo: Tipo,
  texto: string | null,
  peso: number,
  variantes: Objetos,
): void {
  if (!texto?.trim())
    throw new ErrorRecurso(
      400,
      'Cada imagen de Brisa debe tener texto alternativo.',
    );
  if (peso > limiteKb(tipo, variantes.formato)) throw errorPeso();
  if (
    tipo === Tipo.IMAGEN_FIJA_NOTIFICACION &&
    (!variantes.icono_192 || !variantes.icono_512 || !variantes.badge)
  )
    throw errorIcono();
}
