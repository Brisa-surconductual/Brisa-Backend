import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { tieneTexto } from '../entities/reglas-comunes';
import { CondicionLogro } from '../enums/condicion-logro.enum';
import { EstadoLogro } from '../enums/estado-logro.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';

export interface DatosLogro {
  nombre: string;
  descripcion: string | null;
  condicion: CondicionLogro | null;
  idCapitulo: string | null;
  fase: FaseNarrativa | null;
  recurso: string | null;
}

export type CambioLogro = Partial<DatosLogro> & { estado?: EstadoLogro };

export class ErrorLogro extends ExcepcionDominio {
  constructor(
    readonly tipo:
      | 'SOLICITUD_INVALIDA'
      | 'NO_PROCESABLE'
      | 'NO_ENCONTRADO'
      | 'FALLO_INTERNO',
    mensaje: string,
  ) {
    super(mensaje, 'CATALOGO_LOGROS');
  }
}

export const incompleto =
  'La información obligatoria del logro narrativo está incompleta.';
export const condicionInvalida =
  'La condición de desbloqueo del logro narrativo no es válida.';
export const capituloInvalido =
  'El capítulo asociado al logro narrativo no es válido.';
export const faseInvalida =
  'La fase narrativa asociada al logro narrativo no es válida.';
export const recursoInvalido =
  'El recurso visual asociado al logro narrativo no es válido.';

/** Un cambio de condición descarta únicamente la referencia del tipo anterior. */
export function prepararLogro(cambio: CambioLogro, anterior?: DatosLogro) {
  const datos: DatosLogro = {
    nombre: '',
    descripcion: null,
    condicion: null,
    idCapitulo: null,
    fase: null,
    recurso: null,
    ...anterior,
    ...cambio,
  };
  const { condicion } = datos;
  if (condicion !== anterior?.condicion) {
    datos.idCapitulo = cambio.idCapitulo ?? null;
    datos.fase = cambio.fase ?? null;
  }

  if (
    !tieneTexto(datos.nombre) ||
    (cambio.estado === EstadoLogro.ACTIVO &&
      (!tieneTexto(datos.descripcion) || !datos.condicion || !datos.recurso))
  )
    throw new ErrorLogro('SOLICITUD_INVALIDA', incompleto);
  if (
    (datos.idCapitulo && condicion !== CondicionLogro.CAPITULO_COMPLETADO) ||
    (datos.fase && condicion !== CondicionLogro.FASE_ALCANZADA)
  )
    throw new ErrorLogro('SOLICITUD_INVALIDA', condicionInvalida);
  if (condicion === CondicionLogro.CAPITULO_COMPLETADO && !datos.idCapitulo)
    throw new ErrorLogro('NO_PROCESABLE', capituloInvalido);
  if (
    condicion === CondicionLogro.FASE_ALCANZADA &&
    (!datos.fase || !Object.values(FaseNarrativa).includes(datos.fase))
  )
    throw new ErrorLogro('NO_PROCESABLE', faseInvalida);
  return datos;
}
