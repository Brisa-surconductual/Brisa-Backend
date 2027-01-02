import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import {
  contenidoCompleto,
  type ContenidoCapituloProps,
} from '../entities/contenido-capitulo.entity';
import { ordenEtapa, type EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ReglaGamificacionException } from '../exceptions/regla-gamificacion.exception';
import { lenguajeNarrativoValido, mensajesRechazo } from './voz-brisa.policy';

export type Semana = Pick<
  ContenidoCapituloProps,
  'titulo' | 'textoHistoria' | 'mensajeTerapeutico' | 'etapa' | 'expresion'
> & {
  unidad: string | null;
  escenario: string | null;
  accesorios: string[];
};

export interface PosicionSemana {
  id: string;
  fase: number;
  orden: number;
  etapa: EtapaBrisa | null;
  unidad: number | null;
  cronograma?: string | null;
  vivida: boolean;
}

export function exigirUnidad(id: string | null): asserts id is string {
  if (!id)
    throw new ReglaGamificacionException(
      'UNIDAD_NO_ASOCIADA',
      'El capítulo debe estar asociado a una unidad temporal del cronograma.',
    );
}

export function validarTexto(semana: Semana) {
  const textos = [
    semana.titulo,
    semana.textoHistoria,
    semana.mensajeTerapeutico,
  ];
  if (textos.some((texto) => texto && !lenguajeNarrativoValido(texto)))
    throw new ReglaGamificacionException(
      'LENGUAJE_NO_VALIDO',
      mensajesRechazo.RECHAZADO_TERMINO_PROHIBIDO,
    );
}

export function validarPublicacion(semana: Semana) {
  exigirUnidad(semana.unidad);
  if (!contenidoCompleto({ ...semana, idVersionEscenario: semana.escenario }))
    throw new ContenidoIncompletoException();
  validarTexto(semana);
}

class ContenidoIncompletoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA';
  constructor() {
    super(
      'El contenido narrativo obligatorio está incompleto.',
      'CONTENIDO_INCOMPLETO',
    );
  }
}

/** RF-109/114: se compara por posición narrativa, incluso entre fases y con huecos. */
export function validarSecuencia(
  actual: PosicionSemana,
  semanas: PosicionSemana[],
) {
  for (const otra of semanas) {
    const diferencia = actual.fase - otra.fase || actual.orden - otra.orden;
    if (
      diferencia &&
      actual.cronograma === otra.cronograma &&
      actual.unidad !== null &&
      otra.unidad !== null &&
      diferencia * (actual.unidad - otra.unidad) <= 0
    )
      throw new ReglaGamificacionException(
        'MAPEO_NO_LINEAL',
        'La unidad no respeta el orden de los capítulos.',
      );
    if (!actual.etapa || !otra.etapa) continue;
    const avance = ordenEtapa(actual.etapa) - ordenEtapa(otra.etapa);
    if (
      diferencia * avance < 0 ||
      (otra.id === actual.id && otra.vivida && avance < 0)
    )
      throw new ReglaGamificacionException(
        'ETAPA_NO_VALIDA',
        'La etapa elegida rompe la secuencia: Brisa no puede retroceder.',
      );
  }
}
