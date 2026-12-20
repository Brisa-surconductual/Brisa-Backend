import { readFileSync } from 'fs';
import { join } from 'path';
import { MOMENTOS_ENTREGA, TIPOS_MENSAJE } from '../../domain/mensajes.types';
import {
  prepararContenido,
  prepararMomentos,
} from '../../domain/policies/mensaje.policy';
import {
  detectarTerminos,
  normalizarTexto,
  prepararTerminos,
} from '../../domain/policies/terminos.policy';

// Prueba los datos que la migración entrega (RF-84 y RF-85), no una copia.
const leer = (migracion: string) =>
  readFileSync(
    join(process.cwd(), 'prisma/migrations', migracion, 'migration.sql'),
    'utf8',
  );

const sql = leer('20261219140000_notificaciones_mensajes_voz_brisa_rf84_rf85');

const nuevos = [
  ...sql.matchAll(/\(\s*\d+,\s*'([^']+)',\s*'([^']+)'\s*\)/g),
].map(([, normalizado, termino]) => ({ normalizado, termino }));

const iniciales = [
  ...leer('20261213120000_notificaciones_banco_mensajes')
    .split('FROM unnest(ARRAY[')[1]
    .split('])')[0]
    .matchAll(/'([^']+)'/g),
].map(([, termino]) => termino);

const lista = [...iniciales, ...nuevos.map((t) => t.termino)];

const mensajes = [
  ...sql
    .split('semilla (tipo, contenido) AS (')[1]
    .split('INSERT INTO')[0]
    .matchAll(/\(\s*'([A-Z_]+)',\s*'([^']+)'\s*\)/g),
].map(([, tipo, contenido]) => ({ tipo, contenido }));

const momentos = [
  ...sql
    .split(']::notificaciones.momento_entrega_enum[]')[0]
    .split('ARRAY[')[1]
    .matchAll(/'([A-Z_]+)'/g),
].map(([, momento]) => momento);

const GRUPOS = {
  consumo: `vapeado, vapeaste, vapeas, consumo, consumos, consumir, consumes,
    consumiste, consumido, consumiendo, fumas, fumaste, fumado, sustancia,
    sustancias, adicción, adicto, adicta, dependencia, abstinencia`,
  'recaída y estado emocional': `recaída, recaídas, recaer, recaes, recaíste,
    recaí, recaído, recayendo, días sin, día sin, antojo, antojos, craving,
    ansiedad, ansioso, ansiosa, estrés, estresado, estresada, triste, tristeza,
    depresión, deprimido, deprimida, angustia, estado de ánimo`,
  'culpa, regaño, presión y urgencia': `culpa, culpable, fallaste, fallar,
    fracaso, fracasaste, decepción, decepcionaste, debes, deberías, tienes que,
    urgente, urgencia, ya mismo, ahora mismo, última oportunidad, no olvides,
    no faltes, no pierdas, perderás, abandonaste, te olvidaste`,
};

const separar = (grupo: string) =>
  grupo.split(',').map((t) => t.trim().replace(/\s+/g, ' '));

describe('Semilla en la voz de Brisa: términos (RF-85)', () => {
  it('agrega exactamente los términos aprobados de los tres grupos', () => {
    expect(nuevos.map((t) => t.termino)).toEqual(
      Object.values(GRUPOS).flatMap(separar),
    );
  });

  it('guarda cada término normalizado igual que la aplicación', () => {
    for (const { normalizado, termino } of nuevos)
      expect(normalizado).toBe(normalizarTexto(termino));
  });

  it('no repite términos ya existentes y la lista sigue siendo editable', () => {
    expect(prepararTerminos(lista)).toEqual(lista);
  });

  it.each([
    'Llevas 3 días sin vapear',
    '¿Volviste a consumir hoy?',
    'Sé que sientes ansiedad',
    'Recaíste otra vez',
    'Fallaste, debes volver ya mismo',
    'Última oportunidad: no pierdas tu racha',
  ])('no deja activar "%s"', (texto) => {
    expect(detectarTerminos(texto, lista)).not.toEqual([]);
  });
});

describe('Semilla en la voz de Brisa: mensajes (RF-84 y RF-86)', () => {
  it('cubre cada tipo en cada momento', () => {
    expect(mensajes.map((m) => m.tipo)).toEqual([...TIPOS_MENSAJE]);
    expect(prepararMomentos(momentos)).toEqual([...MOMENTOS_ENTREGA]);
  });

  it.each(mensajes)('"$contenido" se puede activar', ({ contenido }) => {
    expect(prepararContenido(contenido)).toBe(contenido);
    expect(detectarTerminos(contenido, lista)).toEqual([]);
  });
});

// Prisma migrate deploy no abre una transacción por archivo.
describe('Semilla en la voz de Brisa: aplicación', () => {
  it('corre en una sola transacción que empieza por el candado de la lista', () => {
    const sentencias = sql.replace(/^\s*--.*$/gm, '').trim();

    expect(sentencias).toMatch(
      /^BEGIN;\s+SELECT unica FROM notificaciones\.configuracion_terminos FOR UPDATE;/,
    );
    expect(sentencias).toMatch(/COMMIT;$/);
  });
});
