import {
  detectarTerminos,
  normalizarTexto,
} from '../../../../shared/domain/terminos-brisa';
import { CanalTexto as Canal } from '../enums/canal-texto.enum';
import { ResultadoValidacionLenguaje as Resultado } from '../enums/resultado-validacion-lenguaje.enum';
import { SituacionVoz as Situacion } from '../enums/situacion-voz.enum';
import { TonoVoz as Tono } from '../enums/tono-voz.enum';

export interface FraseBrisa {
  situacion: Situacion;
  tono: Tono;
  canal: Canal;
  texto: string;
}

// RF-167 pide frases cortas. Se usa el límite de la pantalla bloqueada de RF-84.
export const MAXIMO_CARACTERES = 160;
export const TEXTO_NEUTRO = 'Estoy aquí contigo.';

const tonos: Record<Situacion, readonly Tono[]> = {
  BIENVENIDA: [Tono.CALIDO],
  LOGRO_RACHA: [Tono.ALEGRE_SIN_EXAGERAR],
  SOS: [Tono.CALMADO, Tono.ACOMPANANTE],
  RECAIDA: [Tono.ACOMPANANTE, Tono.CALMADO],
  INACTIVIDAD: [Tono.SUAVE],
  FINALIZACION: [Tono.ORGULLOSO_SERENO],
  TOQUE_CONTEXTUAL: [Tono.CALIDO, Tono.SUAVE, Tono.CALMADO, Tono.ACOMPANANTE],
};

export const mensajesRechazo = {
  RECHAZADO_TERMINO_PROHIBIDO:
    'El texto no cumple las reglas de lenguaje de Brisa.',
  RECHAZADO_PRIVACIDAD:
    'El texto de la notificación debe ser apto para verse con el dispositivo bloqueado.',
  RECHAZADO_TONO: 'El tono del texto no corresponde a la situación.',
};

export function tonoParaRespaldo(situacion: Situacion): Tono {
  return tonos[situacion][0];
}

const prohibidos = [
  'culpa',
  'culpable',
  'fallaste',
  'fallar',
  'fracaso',
  'fracasaste',
  'decepción',
  'decepcionaste',
  'no me decepciones',
  'decepcionado de ti',
  'decepcionada de ti',
  'es tu responsabilidad',
  'te estás quedando atrás',
  'todos lo logran menos tú',
  'debes',
  'deberías',
  'tienes que',
  'hay que',
  'urgente',
  'urgencia',
  'ya mismo',
  'ahora mismo',
  'última oportunidad',
  'no olvides',
  'no faltes',
  'no pierdas',
  'perderás',
  'abandonaste',
  'te olvidaste',
  'obligatorio',
  'obligatoria',
  'es tu deber',
  'apúrate',
  'date prisa',
  'de inmediato',
  'sin excusas',
  'no me falles',
  'qué vergüenza',
  'te portaste mal',
  'te lo advertí',
  'otra vez fallaste',
  'adicción',
  'adicto',
  'adicta',
  'dependencia',
  'abstinencia',
  'diagnóstico',
  'tratamiento',
  'paciente',
  'trastorno',
  'síntoma',
  'síntomas',
  'patología',
  'clínico',
  'clínica',
  'terapia',
  'craving',
  'nicotina',
  'tabaco',
  'cannabis',
  'marihuana',
  'cocaína',
  'alcohol',
  'droga',
  'drogas',
  'vape',
  'vapes',
  'vapeo',
  'vapear',
  'vapeando',
  'vapeador',
  'vaper',
  'vapers',
  'pod',
  'pods',
  'cigarrillo',
  'cigarrillos',
  'cigarro',
  'fumar',
  'fumando',
  'sustancia',
  'sustancias',
  'me abandonas',
  'me descuidas',
  'cuídame',
  'aliméntame',
  'tengo hambre',
  'tengo sed',
  'me marchito',
  'me muero',
  'me pongo triste',
  'me haces sufrir',
  'me decepcionas',
  'castigo',
  'retrocediste',
  'perdiste tu racha',
  'días perdidos',
  'perdiste días',
  'tu diario',
  'tu registro de consumo',
  'tus métricas',
  'tus indicadores',
  'tus estadísticas',
];

const privacidad = [
  'consumo',
  'consumos',
  'consumir',
  'consumes',
  'consumiste',
  'consumido',
  'consumiendo',
  'fumas',
  'fumaste',
  'fumado',
  'vapeado',
  'vapeaste',
  'vapeas',
  'recaída',
  'recaídas',
  'recaer',
  'recaes',
  'recaíste',
  'recaí',
  'recaído',
  'recayendo',
  'días sin',
  'día sin',
  'antojo',
  'antojos',
  'craving',
  'ansiedad',
  'ansioso',
  'ansiosa',
  'estrés',
  'estresado',
  'estresada',
  'triste',
  'tristeza',
  'depresión',
  'deprimido',
  'deprimida',
  'angustia',
  'estado de ánimo',
  'emocional',
  'emociones',
  'miedo',
  'enojado',
  'enojada',
  'frustración',
  'te sientes',
  'te sentiste',
  'te angustia',
  'estás mal',
  'estás feliz',
  'tu ánimo',
  'tu salud mental',
  'vapeo',
  'vapear',
  'vapeando',
  'vapeador',
  'vape',
  'nicotina',
  'cigarrillo',
  'fumar',
];

const comparacion =
  /\b(?:otros? (?:usuarios?|estudiantes?|participantes?)|tus (?:compañeros|amigos)|los demas|los otros|el resto|todos los demas|mejor que tu|peor que tu|mas que tu|menos que tu|como (?:ellos|ellas|todos)|a diferencia de|a tu edad)\b/u;
const chantaje =
  /\b(?:por tu culpa|si de verdad|si te importo|si me quieres|si me quisieras|decepcionarme|me vas a dejar|brisa (?:esta|se pone|se pondra|estara|llora|sufre|se entristece)|me (?:pondre|sentire|quedare) (?:triste|sola)|me haces (?:triste|llorar)|si no (?:vuelves|vienes|entras|regresas|lo haces) (?:me|te|voy|brisa|perderas|estar[eé]))\b/u;
const festivo =
  /\b(?:felicidades|felicitaciones|enhorabuena|bravo|genial|fantastico|increible|hurra|fiesta|festejemos|celebr(?:a|ar|amos|emos|acion)|broma|chiste|jaj[a-z]*|jeje|jiji|lol|aplausos|campeon|campeona|viva|victoria|lo lograste|vamos con todo|que alegria)\b|[🎉🎊🥳🏆😂🤣👏🎈]/u;
const formal =
  /\b(?:usted|ustedes|vosotros|vosotras|vuestra|vuestro|señor|señora)\b/u;
const cercano =
  /\b(?:hola|contigo|conmigo|juntos|juntas|tu|tus|te|ti|yo|me|mi|aqui|estoy|estare|sigo|seguimos|acompaño|acompañarte|puedes|quieras|quieres|tienes|has|vas|eres|recorriste|lograste|hiciste|mira|respira|gracias|bienvenid[oa]|que bueno|verte|volver|vamos|paso a paso|a tu ritmo)\b/u;

function lenguajeProhibido(palabras: string): boolean {
  return Boolean(
    detectarTerminos(palabras, prohibidos).length ||
    comparacion.test(palabras) ||
    chantaje.test(palabras) ||
    /\b(?:vape\w*|nicotin\w*|cigarr\w*|diagnostic\w*|adicci\w*|dependen\w*|reproche|reg[aá]ño)\b/u.test(
      palabras,
    ),
  );
}

/** RF-167 para narración en la app. Admite párrafos y títulos. */
export function lenguajeNarrativoValido(texto: string): boolean {
  const palabras = normalizarTexto(texto)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return (
    Boolean(palabras) &&
    !lenguajeProhibido(palabras) &&
    !formal.test(palabras) &&
    !/[{}<>]|https?:\/\/|\bwww\.|\p{Cc}|\p{Bidi_Control}/u.test(
      texto.replace(/[\r\n\t]/g, ' '),
    )
  );
}

export function validarVoz(
  frase: FraseBrisa,
  terminos: string[] = [],
): Resultado {
  const texto = normalizarTexto(frase.texto);
  const palabras = texto.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (
    !palabras ||
    [...frase.texto.trim()].length > MAXIMO_CARACTERES ||
    /[{}<>]|https?:\/\/|\bwww\.|\p{Cc}|\p{Bidi_Control}/u.test(frase.texto)
  )
    return Resultado.RECHAZADO_TERMINO_PROHIBIDO;

  if (
    frase.canal !== Canal.APP &&
    (detectarTerminos(palabras, privacidad).length ||
      detectarTerminos(texto, terminos).length ||
      detectarTerminos(palabras, terminos).length ||
      /\b(?:consum\w*|vape\w*|reca[iy]\w*|fum\w*)\b/u.test(palabras))
  )
    return Resultado.RECHAZADO_PRIVACIDAD;

  if (lenguajeProhibido(palabras)) return Resultado.RECHAZADO_TERMINO_PROHIBIDO;

  const sensible =
    frase.situacion === Situacion.SOS || frase.situacion === Situacion.RECAIDA;
  if (
    !tonos[frase.situacion].includes(frase.tono) ||
    formal.test(palabras) ||
    !cercano.test(palabras) ||
    (sensible && (festivo.test(texto) || /[!¡]/.test(texto))) ||
    (frase.situacion === Situacion.RECAIDA &&
      /\b(?:reca[iy]\w*|fallo|fallaste|perdiste|perdidos|dias sin|de nuevo|otra vez)\b/u.test(
        palabras,
      ))
  )
    return Resultado.RECHAZADO_TONO;
  return Resultado.APROBADO;
}
