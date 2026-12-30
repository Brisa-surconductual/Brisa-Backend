// Ejecuta todas las e2e del repositorio, cada una contra su propia base desechable.
// Las bases son copias de una plantilla ya migrada. Falla si una prueba falla, no carga
// o se salta algún caso: sin su variable, una spec usa describe.skip y Jest saldría en verde.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const servidor = new URL(
  process.env.E2E_POSTGRES_URL ??
    'postgresql://postgres:postgres@127.0.0.1:5432/postgres',
);
const redis = new URL(process.env.E2E_REDIS_URL ?? 'redis://127.0.0.1:6379');
const plantilla = process.env.E2E_PLANTILLA ?? 'prisma_test_db';
const concurrencia = Number(process.env.E2E_CONCURRENCIA ?? 2);
const salida = mkdtempSync(join(tmpdir(), 'brisa-e2e-'));

// Este script crea y borra bases: solo contra un servidor local.
for (const url of [servidor, redis]) {
  if (url.hostname !== '127.0.0.1')
    throw new Error(`Se esperaba 127.0.0.1 y llegó ${url.hostname}.`);
}

const urlBase = (base, usuario) => {
  const url = new URL(servidor);
  url.pathname = `/${base}`;
  if (usuario) url.username = usuario;
  return url.toString();
};

// Algunas specs exigen un nombre de base que no se puede derivar de su prefijo.
const BASES = {
  'test/diario/registro-entrada.e2e-spec.ts': 'brisa_diario_registro',
  'test/diario/sugerencias-nube.e2e-spec.ts': 'brisa_diario_nube_fix',
  'test/notificaciones/historial-rf95.e2e-spec.ts': 'brisa_rf95_scratch',
  'test/notificaciones/preferencia-rf96.e2e-spec.ts': 'brisa_rf96_scratch',
  'test/notificaciones/semilla-voz-brisa-rf84-rf85.e2e-spec.ts':
    'brisa_rf84_rf85_ci',
  'test/seguimiento/cierre-hora-fin-rf75.e2e-spec.ts': 'brisa_rf75_cierre_ci',
  'test/seguimiento/proceso-diario-rf75.e2e-spec.ts': 'brisa_rf75_diario_ci',
};

function preparar(spec, indice) {
  const codigo = readFileSync(spec, 'utf8');
  const variables = [
    ...new Set(
      [...codigo.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1]),
    ),
  ];
  const bases = variables.filter((v) => v.endsWith('_DATABASE_URL'));
  const interruptor = variables.find((v) => v.endsWith('_E2E_REAL_DB'));
  const prefijo = codigo.includes('brisa_m06_')
    ? `brisa_m06_${indice}_`
    : codigo.match(/brisa_(?:rf\d+b?|motor|traz|seguimiento)_/)?.[0];
  const base =
    bases.length || interruptor
      ? (BASES[spec] ?? `${prefijo ?? `brisa_e2e_${indice}_`}ci`)
      : null;

  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([clave]) => !/DATABASE_URL|REDIS/.test(clave),
    ),
  );
  // Las specs sin base propia no deben conectarse a ninguna.
  env.DATABASE_URL = 'postgresql://ci:ci@127.0.0.1:1/ci';
  if (interruptor) {
    env[interruptor] = '1';
    env.DATABASE_URL = urlBase(base);
  }
  for (const v of bases)
    env[v] = urlBase(base, v.includes('_APP_') ? 'brisa_app' : undefined);
  // Cada spec con Redis fija el puerto que acepta; si no lo fija, sirve el puerto normal.
  for (const v of variables.filter((x) => x.endsWith('_TEST_REDIS_URL'))) {
    const url = new URL(redis);
    url.port = codigo.match(/'(563\d\d)'/)?.[1] ?? redis.port;
    env[v] = url.toString();
  }
  return { base, env };
}

async function sql(sentencia, base = 'postgres') {
  const cliente = new Client({ connectionString: urlBase(base) });
  await cliente.connect();
  try {
    await cliente.query(sentencia);
  } finally {
    await cliente.end();
  }
}

function jest(spec, env, informe) {
  return new Promise((resolver) => {
    const proceso = spawn(
      process.execPath,
      [
        require.resolve('jest/bin/jest'),
        '--config',
        'test/jest-e2e.json',
        '--runInBand',
        '--forceExit',
        '--json',
        `--outputFile=${informe}`,
        '--runTestsByPath',
        spec,
      ],
      { env },
    );
    let texto = '';
    proceso.stdout.on('data', (d) => (texto += d));
    proceso.stderr.on('data', (d) => (texto += d));
    const limite = setTimeout(() => proceso.kill('SIGKILL'), 7 * 60_000);
    proceso.on('close', (codigo) => {
      clearTimeout(limite);
      resolver({ codigo, texto });
    });
  });
}

async function ejecutar(spec, indice) {
  const inicio = Date.now();
  const { base, env } = preparar(spec, indice);
  const informe = join(salida, `${indice}.json`);
  if (base) {
    await sql(`DROP DATABASE IF EXISTS ${base} WITH (FORCE)`);
    await sql(`CREATE DATABASE ${base} TEMPLATE ${plantilla}`);
    // Las pruebas de M06 abren sesiones reales. Los permisos de M01 se
    // preparan solo en la copia desechable, antes de conectar como brisa_app.
    if (base.startsWith('brisa_m06_')) {
      await sql(
        `GRANT SELECT ON usuario.usuarios, usuario.sesiones TO brisa_app;
         GRANT UPDATE (fecha_ultima_interaccion, estado_aplicacion)
           ON usuario.sesiones TO brisa_app;`,
        base,
      );
    }
  }
  const { codigo, texto } = await jest(spec, env, informe);
  if (base) await sql(`DROP DATABASE IF EXISTS ${base} WITH (FORCE)`);

  let r = {};
  try {
    r = JSON.parse(readFileSync(informe, 'utf8'));
  } catch {
    // Sin informe, la spec cuenta como fallida.
  }
  const bien =
    codigo === 0 &&
    r.success === true &&
    r.numRuntimeErrorTestSuites === 0 &&
    r.numPendingTests === 0 &&
    r.numPassedTests > 0 &&
    r.numPassedTests === r.numTotalTests;
  const resumen = `${spec}: aprobados=${r.numPassedTests ?? 0}/${r.numTotalTests ?? 0} omitidos=${r.numPendingTests ?? 0} (${Math.round((Date.now() - inicio) / 1000)} s)`;
  console.log(bien ? `OK    ${resumen}` : `FALLA ${resumen}`);
  if (!bien) console.log(`::group::Salida de ${spec}\n${texto}\n::endgroup::`);
  return { spec, bien, casos: r.numPassedTests ?? 0 };
}

const specs = readdirSync('test', { recursive: true })
  .map((ruta) => `test/${ruta.replaceAll('\\', '/')}`)
  .filter((ruta) => ruta.endsWith('.e2e-spec.ts'))
  .sort();

// Dos specs con la misma base no pueden correr a la vez.
const nombres = specs.map((spec, i) => preparar(spec, i).base).filter(Boolean);
const repetidos = [
  ...new Set(nombres.filter((n, i) => nombres.indexOf(n) !== i)),
];
if (repetidos.length)
  throw new Error(`Bases repetidas entre specs: ${repetidos.join(', ')}`);

const resultados = [];
let siguiente = 0;
await Promise.all(
  Array.from({ length: concurrencia }, async () => {
    while (siguiente < specs.length) {
      const indice = siguiente++;
      resultados.push(await ejecutar(specs[indice], indice));
    }
  }),
);

const fallidas = resultados.filter((r) => !r.bien);
const casos = resultados.reduce((total, r) => total + r.casos, 0);
console.log(
  `\nSpecs: ${resultados.length - fallidas.length}/${specs.length} en verde. Casos aprobados: ${casos}.`,
);
if (specs.length === 0 || fallidas.length) {
  for (const { spec } of fallidas)
    console.log(`::error::E2E incompleta: ${spec}`);
  process.exit(1);
}
