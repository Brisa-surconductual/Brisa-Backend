import {
  type FranjaHoraria,
  type ParametrosNotificacion,
  ParametrosNotificacionError,
  SEGMENTOS_FRANJA,
  type TipoParametro,
} from '../parametros.types';

/** Máximos fijados por psicología: se pueden bajar, nunca subir (RF-87). */
const MAXIMOS_DIARIOS = { dias_habiles: 2, fines_semana: 3 };
/** Horas entre notificaciones (RF-88). */
const INTERVALO = { minimo: 3, maximo: 12 };

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/u;

const franja = (
  segmento: FranjaHoraria['segmento'],
  hora_inicio: string,
  hora_fin: string,
): FranjaHoraria => ({
  segmento,
  hora_inicio,
  hora_fin,
  habilitada_dias_habiles: true,
  habilitada_fines_semana: true,
});

/** Los mismos valores que siembra la migración. */
export const PARAMETROS_POR_DEFECTO: ParametrosNotificacion = {
  LIMITE_DIARIO: { ...MAXIMOS_DIARIOS },
  INTERVALO_MINIMO: { horas: INTERVALO.minimo },
  FRANJAS_HORARIAS: [
    franja('MANANA', '07:00', '11:59'),
    franja('TARDE', '12:00', '17:59'),
    franja('NOCHE', '18:00', '21:59'),
  ],
};

const valorInvalido = () =>
  new ParametrosNotificacionError(
    'VALOR_PARAMETRO_INVALIDO',
    'El valor ingresado no es válido para este parámetro. Verifique el rango permitido.',
  );

/** Objeto con exactamente esas claves; si no, el valor se rechaza. */
function conClaves(valor: unknown, claves: string[]): Record<string, unknown> {
  if (
    valor === null ||
    typeof valor !== 'object' ||
    Array.isArray(valor) ||
    Object.keys(valor).length !== claves.length ||
    !claves.every((clave) => clave in valor)
  )
    throw valorInvalido();
  return valor as Record<string, unknown>;
}

function entero(valor: unknown, minimo: number, maximo: number): number {
  if (!Number.isInteger(valor)) throw valorInvalido();
  const numero = valor as number;
  if (numero < minimo || numero > maximo) throw valorInvalido();
  return numero;
}

function limiteDiario(valor: unknown): ParametrosNotificacion['LIMITE_DIARIO'] {
  const objeto = conClaves(valor, ['dias_habiles', 'fines_semana']);
  return {
    dias_habiles: entero(objeto.dias_habiles, 1, MAXIMOS_DIARIOS.dias_habiles),
    fines_semana: entero(objeto.fines_semana, 1, MAXIMOS_DIARIOS.fines_semana),
  };
}

function intervaloMinimo(
  valor: unknown,
): ParametrosNotificacion['INTERVALO_MINIMO'] {
  const { horas } = conClaves(valor, ['horas']);
  return { horas: entero(horas, INTERVALO.minimo, INTERVALO.maximo) };
}

function leerFranja(valor: unknown): FranjaHoraria {
  const objeto = conClaves(valor, [
    'segmento',
    'hora_inicio',
    'hora_fin',
    'habilitada_dias_habiles',
    'habilitada_fines_semana',
  ]);
  if (
    typeof objeto.hora_inicio !== 'string' ||
    typeof objeto.hora_fin !== 'string' ||
    typeof objeto.habilitada_dias_habiles !== 'boolean' ||
    typeof objeto.habilitada_fines_semana !== 'boolean'
  )
    throw valorInvalido();
  return objeto as FranjaHoraria;
}

function franjasHorarias(valor: unknown): FranjaHoraria[] {
  if (!Array.isArray(valor) || valor.length !== SEGMENTOS_FRANJA.length)
    throw valorInvalido();
  const leidas = valor.map(leerFranja);
  const franjas = SEGMENTOS_FRANJA.map((segmento) => {
    const encontrada = leidas.find((f) => f.segmento === segmento);
    if (!encontrada) throw valorInvalido();
    return { ...encontrada };
  });

  if (!franjas.every((f) => HORA.test(f.hora_inicio) && HORA.test(f.hora_fin)))
    throw new ParametrosNotificacionError(
      'FORMATO_HORA_INVALIDO',
      'El formato de hora ingresado no es válido. Utilice el formato HH:MM en el rango 00:00 a 23:59.',
    );

  // HH:MM con dos dígitos se puede comparar como texto.
  const invertida = franjas.find((f) => f.hora_inicio >= f.hora_fin);
  if (invertida)
    throw new ParametrosNotificacionError(
      'HORARIO_FRANJA_INVALIDO',
      `La hora de inicio de la franja debe ser anterior a su hora de fin. Verifique la configuración de la franja ${invertida.segmento}.`,
    );

  // Rangos inclusivos: 07:00–11:59 y 12:00–17:59 no se solapan.
  const solapadas = franjas.some((a, i) =>
    franjas
      .slice(i + 1)
      .some((b) => a.hora_inicio <= b.hora_fin && b.hora_inicio <= a.hora_fin),
  );
  if (solapadas)
    throw new ParametrosNotificacionError(
      'FRANJAS_SOLAPADAS',
      'Las franjas horarias configuradas se solapan entre sí. Las franjas MAÑANA, TARDE y NOCHE deben tener rangos de tiempo no superpuestos.',
    );

  if (
    !franjas.some((f) => f.habilitada_dias_habiles) ||
    !franjas.some((f) => f.habilitada_fines_semana)
  )
    throw new ParametrosNotificacionError(
      'SIN_FRANJA_HABILITADA',
      'Debe habilitar al menos una franja horaria para días hábiles y al menos una para fines de semana.',
    );

  return franjas;
}

const VALIDADORES: {
  [T in TipoParametro]: (valor: unknown) => ParametrosNotificacion[T];
} = {
  LIMITE_DIARIO: limiteDiario,
  INTERVALO_MINIMO: intervaloMinimo,
  FRANJAS_HORARIAS: franjasHorarias,
};

/** Devuelve el valor limpio o lanza el rechazo de RF-87, RF-88 o RF-89. */
export function validarParametro<T extends TipoParametro>(
  tipo: T,
  valor: unknown,
): ParametrosNotificacion[T] {
  return VALIDADORES[tipo](valor);
}

/** Forma canónica de un valor JSON: claves de objeto ordenadas. */
function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor === null || typeof valor !== 'object') return valor;
  const objeto = valor as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(objeto)
      .sort()
      .map((clave) => [clave, canonico(objeto[clave])]),
  );
}

/**
 * Mismo contenido, sin importar el orden de las claves ni el prototipo (la
 * petición y la base de datos usan analizadores distintos).
 */
export function mismoValor(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonico(a)) === JSON.stringify(canonico(b));
}
