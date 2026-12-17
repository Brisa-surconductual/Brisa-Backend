import { TipoEntradaRespuesta } from '../enums/tipo-entrada-respuesta.enum';

/** RF-43: la pregunta inicial del SOS; se crea y se exige al publicar. */
export const ESCALA_DESEO_SOS = {
  tipo: TipoEntradaRespuesta.ESCALA,
  min: 0,
  max: 10,
  obligatorio: false,
} as const;

export const VARIABLE_DESEO_SOS = 'NIVEL_CRAVING';

/**
 * RF-43: primer paso fijo del subflujo SOS, la pregunta del deseo de vapear
 * (escala de 0 a 10, omitible, etiquetada como NIVEL_CRAVING).
 */
export function contenidoNodoInicialSos(): Record<string, unknown> {
  return {
    bloques: [
      {
        orden: 1,
        tipo: 'TEXTO',
        texto: 'Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?',
      },
    ],
    entrada: { ...ESCALA_DESEO_SOS },
    variable: { codigo: VARIABLE_DESEO_SOS },
  };
}
