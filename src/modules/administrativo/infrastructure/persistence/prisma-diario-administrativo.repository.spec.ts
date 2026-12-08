import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';
import type { ConsultaEntradasDiario } from '../../domain/repositories/diario-administrativo.repository';
import { PrismaDiarioAdministrativoRepository } from './prisma-diario-administrativo.repository';

/*
 * RF-48 sin base de datos: se captura el SQL que genera el repositorio y se
 * comprueban la condición, los parámetros, el orden y el total. La ejecución
 * real queda para la prueba de integración (PostgreSQL local) y la manual.
 */

const CODIGO = 'P-1A2B3C4D';
const SIN_FILTROS: ConsultaEntradasDiario = {
  offset: 0,
  limit: 20,
  fecha_inicio: null,
  fecha_fin: null,
  codigo_estado: null,
};

function txSimulado(respuestas: unknown[][]) {
  const consultas: Prisma.Sql[] = [];
  const $queryRaw = jest.fn(
    (cadenas: TemplateStringsArray, ...valores: unknown[]) => {
      consultas.push(Prisma.sql(cadenas, ...valores));
      return Promise.resolve(respuestas.shift() ?? []);
    },
  );
  return {
    tx: { $queryRaw } as unknown as Prisma.TransactionClient,
    consultas,
  };
}

const plano = (sql: Prisma.Sql) => sql.text.replace(/\s+/gu, ' ').trim();

function fila(id: string) {
  return {
    id_entrada: id,
    estado_emocional: 'Ansioso',
    codigo_estado: 'ANSIOSO',
    nivel_deseo_consumo: null,
    deseo_no_seguro: true,
    fecha_hora_registro: new Date('2026-12-08T04:59:59.000Z'),
    contenido_texto: 'Texto',
    conteo_palabras: 1,
    // Columnas que la vista no expone, por si alguna vez llegaran.
    id_usuario: '6b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    fecha_local: '2026-12-07',
    codigo_participante: CODIGO,
  };
}

describe('PrismaDiarioAdministrativoRepository.listar (RF-48)', () => {
  const repositorio = new PrismaDiarioAdministrativoRepository();

  it('pagina y cuenta sobre la misma condición filtrada', async () => {
    const { tx, consultas } = txSimulado([[], [{ total: 3 }]]);
    const consulta = {
      offset: 10,
      limit: 5,
      fecha_inicio: '2026-12-01',
      fecha_fin: '2026-12-07',
      codigo_estado: 'ANSIOSO',
    };
    const resultado = await repositorio.listar(tx, CODIGO, consulta);
    expect(resultado.total).toBe(3);

    const [pagina, conteo] = consultas;
    const donde = (sql: Prisma.Sql) =>
      plano(sql).split(' WHERE ')[1].split(' ORDER BY ')[0];
    expect(donde(pagina)).toBe(donde(conteo));
    expect(plano(pagina)).toContain('FROM diario.vw_entradas_administrativo');
    expect(plano(conteo)).toContain('FROM diario.vw_entradas_administrativo');
    expect(plano(conteo)).toContain('count(*)');
    expect(plano(conteo)).not.toContain('LIMIT');

    // Página: mismos valores de la condición, más LIMIT y OFFSET al final.
    expect(conteo.values).toEqual([
      CODIGO,
      '2026-12-01',
      '2026-12-01',
      '2026-12-07',
      '2026-12-07',
      'ANSIOSO',
      'ANSIOSO',
    ]);
    expect(pagina.values).toEqual([...conteo.values, 5, 10]);
  });

  it('ordena por fecha descendente con desempate estable por id_entrada', async () => {
    const { tx, consultas } = txSimulado([[], [{ total: 0 }]]);
    await repositorio.listar(tx, CODIGO, SIN_FILTROS);
    expect(plano(consultas[0])).toMatch(
      /ORDER BY fecha_hora_registro DESC, id_entrada DESC LIMIT \$\d+ OFFSET \$\d+$/u,
    );
  });

  it('compara días de Colombia con fecha_local y deja los nulos como «sin filtro»', async () => {
    const { tx, consultas } = txSimulado([[], [{ total: 0 }]]);
    await repositorio.listar(tx, CODIGO, {
      ...SIN_FILTROS,
      fecha_inicio: '2026-12-01',
    });
    const sql = plano(consultas[0]);
    expect(sql).toMatch(/\$2::date IS NULL OR fecha_local >= \$3::date/u);
    expect(sql).toMatch(/\$4::date IS NULL OR fecha_local <= \$5::date/u);
    expect(sql).toMatch(
      /\$6::varchar IS NULL OR codigo_estado = \$7::varchar/u,
    );
    expect(sql).not.toContain('fecha_hora_registro >=');
    expect(consultas[0].values.slice(1, 7)).toEqual([
      '2026-12-01',
      '2026-12-01',
      null,
      null,
      null,
      null,
    ]);
  });

  it('el día no depende de la zona horaria de Node: la fecha viaja como texto', async () => {
    const original = process.env.TZ;
    process.env.TZ = 'Asia/Tokyo';
    try {
      const { tx, consultas } = txSimulado([[], [{ total: 0 }]]);
      await repositorio.listar(tx, CODIGO, {
        ...SIN_FILTROS,
        fecha_inicio: '2026-12-07',
        fecha_fin: '2026-12-07',
      });
      expect(consultas[0].values).toContain('2026-12-07');
      expect(consultas[0].values.some((valor) => valor instanceof Date)).toBe(
        false,
      );
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });

  it('fecha_local de la vista es el día en America/Bogota, calculado por PostgreSQL', () => {
    const migracion = readFileSync(
      join(
        __dirname,
        '../../../../../prisma/migrations/20261128152453_modulo_diario/migration.sql',
      ),
      'utf8',
    );
    expect(migracion).toContain(
      "fecha_local date GENERATED ALWAYS AS ((fecha_hora_registro AT TIME ZONE 'America/Bogota')::date) STORED",
    );
    expect(migracion).toMatch(
      /CREATE VIEW diario\.vw_entradas_administrativo[\s\S]*?e\.fecha_local[\s\S]*?;/u,
    );
  });

  it('mapea campo a campo: nunca expone id_usuario ni columnas internas', async () => {
    const { tx } = txSimulado([
      [fila('b0000000-0000-4000-8000-000000000002')],
      [{ total: 1 }],
    ]);
    const { items } = await repositorio.listar(tx, CODIGO, SIN_FILTROS);
    expect(items).toEqual([
      {
        id_entrada: 'b0000000-0000-4000-8000-000000000002',
        estado_emocional: 'Ansioso',
        codigo_estado: 'ANSIOSO',
        nivel_deseo_consumo: null,
        deseo_no_seguro: true,
        fecha_hora_registro: '2026-12-08T04:59:59.000Z',
        contenido_texto: 'Texto',
        conteo_palabras: 1,
      },
    ]);
  });

  it('consulta el catálogo de estados con un parámetro', async () => {
    const { tx, consultas } = txSimulado([[{ existe: false }]]);
    await expect(repositorio.existeEstado(tx, 'FELIZ')).resolves.toBe(false);
    expect(plano(consultas[0])).toContain(
      'FROM diario.catalogo_estado_emocional WHERE codigo_estado = $1::varchar',
    );
    expect(consultas[0].values).toEqual(['FELIZ']);
  });
});
