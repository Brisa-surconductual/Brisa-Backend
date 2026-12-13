import { ParametroSeguimientoError } from '../exceptions/parametro-seguimiento.error';
import type { TipoParametro, ValorParametro } from '../parametros-seguimiento';

type Validador = (valor: unknown) => boolean;
const niveles = ['INICIAL', 'EN_AVANCE', 'AVANZADO', 'CONSOLIDADO'];
const codigoEmocional = /^[A-Z][A-Z0-9_]{1,39}$/u;
const esNumero = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

const enRango =
  (min: number, max: number, entero = false): Validador =>
  (valor) =>
    esNumero(valor) &&
    valor >= min &&
    valor <= max &&
    (!entero || Number.isInteger(valor));

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

/** La suma usa los mismos decimales que se envían a JSONB, sin error binario. */
function sumanUno(valores: number[]): boolean {
  const partes = valores.map((valor) => {
    const [mantisa, exponente = '0'] = valor.toString().split('e');
    const [entera, decimal = ''] = mantisa.split('.');
    return {
      digitos: BigInt(entera + decimal),
      escala: decimal.length - Number(exponente),
    };
  });
  const escala = Math.max(0, ...partes.map((parte) => parte.escala));
  const suma = partes.reduce(
    (total, parte) =>
      total + parte.digitos * 10n ** BigInt(escala - parte.escala),
    0n,
  );
  return suma === 10n ** BigInt(escala);
}

function pesos(claves: readonly string[]): Validador {
  return (valor) => {
    if (!esObjeto(valor) || Object.keys(valor).length !== claves.length)
      return false;
    const valores = claves.map((clave) => valor[clave]);
    return (
      valores.every(esNumero) &&
      valores.every((peso) => peso > 0) &&
      sumanUno(valores)
    );
  };
}

function rangosContiguos(valor: unknown): boolean {
  if (!Array.isArray(valor) || valor.length !== niveles.length) return false;
  let limite = 0;
  for (const [indice, rango] of (valor as unknown[]).entries()) {
    if (
      !esObjeto(rango) ||
      rango.nivel !== niveles[indice] ||
      rango.min !== limite ||
      !esNumero(rango.max) ||
      rango.max <= limite ||
      rango.max > 100
    )
      return false;
    limite = rango.max;
  }
  return limite === 100;
}

const puntaje = enRango(0, 100);
const validadores: Record<TipoParametro, Validador> = {
  CRAVING_ELEVADO: enRango(1, 4),
  INACTIVIDAD: enRango(1, 60, true),
  AUSENCIA_RUPTURA_RACHA: enRango(2, 7, true),
  NIVEL_CRAVING_SOS: enRango(1, 5),
  CLASIFICACION_PROGRESO: rangosContiguos,
  UMBRAL_TENDENCIA: enRango(1, 100),
  RANGO_FRECUENCIA_DIARIA: enRango(1, 200, true),
  MINIMO_ENTRADAS_ANALISIS: enRango(1, 100, true),
  PESOS_ADHERENCIA: pesos(['chat', 'diario', 'gamificacion', 'notificaciones']),
  PESOS_PROGRESO: pesos(['consumo', 'adherencia', 'emocional']),
  PUNTAJE_EMOCIONAL: (valor) =>
    esObjeto(valor) &&
    Object.keys(valor).length > 0 &&
    Object.entries(valor).every(
      ([codigo, valor]) => codigoEmocional.test(codigo) && puntaje(valor),
    ),
  REFERENCIA_CUMPLIMIENTO_DIARIO: (valor) =>
    valor === 'OPTIMO' || valor === 'MINIMO',
  HORAS_ABANDONO_SESION: enRango(1, 168, true),
};

export const tiposParametro = Object.freeze(
  Object.keys(validadores) as TipoParametro[],
);

export function esTipoParametro(tipo: string): tipo is TipoParametro {
  return Object.hasOwn(validadores, tipo);
}

export class ValorParametroSeguimiento {
  private constructor(readonly valor: ValorParametro) {}

  static crear(tipo: TipoParametro, valor: unknown): ValorParametroSeguimiento {
    if (!validadores[tipo](valor))
      throw new ParametroSeguimientoError('VALOR_UMBRAL_INVALIDO');
    return new ValorParametroSeguimiento(
      structuredClone(valor as ValorParametro),
    );
  }
}
