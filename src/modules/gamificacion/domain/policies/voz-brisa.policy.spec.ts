import { CanalTexto as Canal } from '../enums/canal-texto.enum';
import { SituacionVoz as Situacion } from '../enums/situacion-voz.enum';
import { TonoVoz as Tono } from '../enums/tono-voz.enum';
import { ResultadoValidacionLenguaje as Resultado } from '../enums/resultado-validacion-lenguaje.enum';
import {
  MAXIMO_CARACTERES,
  TEXTO_NEUTRO,
  validarVoz,
} from './voz-brisa.policy';

const base = {
  situacion: Situacion.BIENVENIDA,
  tono: Tono.CALIDO,
  canal: Canal.APP,
  texto: 'Hola, qué bueno verte por aquí',
};

describe('RF-167 · voz de Brisa', () => {
  it.each([
    [Situacion.BIENVENIDA, Tono.CALIDO, base.texto],
    [
      Situacion.LOGRO_RACHA,
      Tono.ALEGRE_SIN_EXAGERAR,
      'Lo lograste, sigo contigo',
    ],
    [Situacion.SOS, Tono.CALMADO, 'Estoy aquí. Respira conmigo, sin prisa'],
    [Situacion.RECAIDA, Tono.ACOMPANANTE, 'Seguimos juntos, a tu ritmo'],
    [Situacion.INACTIVIDAD, Tono.SUAVE, 'Cuando quieras, aquí estaré'],
    [
      Situacion.FINALIZACION,
      Tono.ORGULLOSO_SERENO,
      'Mira todo el camino que recorriste',
    ],
    [Situacion.TOQUE_CONTEXTUAL, Tono.CALIDO, 'Aquí estoy contigo'],
  ] as const)(
    'acepta el ejemplo de %s en los tres canales',
    (situacion, tono, texto) => {
      for (const canal of Object.values(Canal))
        expect(validarVoz({ situacion, tono, canal, texto })).toBe(
          Resultado.APROBADO,
        );
    },
  );

  it.each([
    'Es tu culpa',
    'Te portaste mal',
    'Tienes que volver ya mismo',
    'Es urgente, vuelve',
    'Tu diagnóstico es grave',
    'Sigue tu tratamiento',
    'Deja la nicotina',
    'Deja el vapeador',
    'Tus compañeros lo hicieron mejor que tú',
    'Otros usuarios avanzan más',
    'Brisa se pone triste si no vienes',
    'Si me quieres, vuelve',
    'Cuídame, tengo hambre',
    'Tu diario dice que estás bien',
    'Tus indicadores mejoran',
    'De\u200bbes volver',
    'TÍENES, QUE volver',
    'Hola {nombre}',
    'Hola, mira https://example.test',
    'Me fallaste',
    'No me decepciones',
    'Volviste a fallar',
  ])('rechaza en APP la frase %s', (texto) => {
    expect(validarVoz({ ...base, texto })).toBe(
      Resultado.RECHAZADO_TERMINO_PROHIBIDO,
    );
  });

  it.each([
    'Tu consumo',
    'Tus días sin fumar',
    'Tu recaída',
    'Tu ansiedad',
    'Estás triste',
    'Tu estado de ánimo',
    'VÁPEO',
    'Tu antojo',
    'Sentiste miedo',
    'Tu estrés',
    '¿Cómo te sientes?',
  ])('protege push y campana frente a %s', (texto) => {
    for (const canal of [Canal.NOTIFICACION_PUSH, Canal.CAMPANA])
      expect(validarVoz({ ...base, canal, texto })).toBe(
        Resultado.RECHAZADO_PRIVACIDAD,
      );
  });

  it.each([Situacion.SOS, Situacion.RECAIDA])(
    'rechaza festejo, humor y tonos incompatibles en %s',
    (situacion) => {
      for (const texto of [
        '¡Lo lograste!',
        'Hola, felicidades',
        'Estoy contigo 🎉',
        'Jajaja, aquí estoy',
        'Te cuento un chiste',
      ])
        expect(
          validarVoz({ ...base, situacion, tono: Tono.ACOMPANANTE, texto }),
        ).toBe(Resultado.RECHAZADO_TONO);
      expect(
        validarVoz({ ...base, situacion, tono: Tono.ALEGRE_SIN_EXAGERAR }),
      ).toBe(Resultado.RECHAZADO_TONO);
    },
  );

  it('bloquea la mención de fallos y días perdidos en recaída', () => {
    expect(
      validarVoz({
        ...base,
        situacion: Situacion.RECAIDA,
        tono: Tono.CALMADO,
        texto: 'Estoy contigo después de la recaída',
      }),
    ).toBe(Resultado.RECHAZADO_TONO);
  });

  it('cuenta puntos de código y respeta el máximo de una frase', () => {
    const texto = 'Hola ' + '🌱'.repeat(MAXIMO_CARACTERES - 5);
    expect(validarVoz({ ...base, texto })).toBe(Resultado.APROBADO);
    expect(validarVoz({ ...base, texto: texto + '🌱' })).toBe(
      Resultado.RECHAZADO_TERMINO_PROHIBIDO,
    );
  });

  it('respeta el vocabulario configurable de M07 y admite el respaldo neutro', () => {
    expect(validarVoz({ ...base, canal: Canal.CAMPANA }, ['verte'])).toBe(
      Resultado.RECHAZADO_PRIVACIDAD,
    );
    expect(validarVoz({ ...base, canal: Canal.APP }, ['verte'])).toBe(
      Resultado.APROBADO,
    );
    for (const situacion of Object.values(Situacion)) {
      const tono = {
        BIENVENIDA: Tono.CALIDO,
        LOGRO_RACHA: Tono.ALEGRE_SIN_EXAGERAR,
        SOS: Tono.CALMADO,
        RECAIDA: Tono.ACOMPANANTE,
        INACTIVIDAD: Tono.SUAVE,
        FINALIZACION: Tono.ORGULLOSO_SERENO,
        TOQUE_CONTEXTUAL: Tono.CALIDO,
      }[situacion];
      expect(
        validarVoz({
          situacion,
          tono,
          canal: Canal.NOTIFICACION_PUSH,
          texto: TEXTO_NEUTRO,
        }),
      ).toBe(Resultado.APROBADO);
    }
  });

  it('rechaza el trato formal y los mensajes impersonales', () => {
    expect(validarVoz({ ...base, texto: 'Hola, usted puede continuar' })).toBe(
      Resultado.RECHAZADO_TONO,
    );
    expect(validarVoz({ ...base, texto: 'Registro completado' })).toBe(
      Resultado.RECHAZADO_TONO,
    );
  });
});
