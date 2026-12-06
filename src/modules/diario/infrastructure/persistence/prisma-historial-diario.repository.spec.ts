import { Prisma } from '@prisma/client';
import { HistorialDiarioException } from '../../application/exceptions/historial-diario.exception';
import { PrismaHistorialDiarioRepository } from './prisma-historial-diario.repository';

const idUsuario = '3d60816b-945b-4f85-91d3-5bfa1656e111';
const sinFiltros = {
  fecha_inicio: null,
  fecha_fin: null,
  codigo_estado: null,
  nivel_deseo_consumo: null,
};

function errorSql(sqlstate: string) {
  return new Prisma.PrismaClientKnownRequestError('fallo de consulta', {
    code: 'P2010',
    clientVersion: 'test',
    meta: { code: sqlstate },
  });
}

describe('PrismaHistorialDiarioRepository (RF-47)', () => {
  const queryRaw = jest.fn<Promise<unknown[]>, unknown[]>();
  const repository = new PrismaHistorialDiarioRepository({
    $queryRaw: queryRaw,
  } as never);

  beforeEach(() => jest.resetAllMocks());

  it.each([true, false])(
    'lee el consentimiento vigente del titular (%s)',
    async (vigente) => {
      queryRaw.mockResolvedValue([{ vigente }]);

      await expect(repository.tieneConsentimiento(idUsuario)).resolves.toBe(
        vigente,
      );
      const [strings, ...valores] = queryRaw.mock.calls[0] as [
        TemplateStringsArray,
        ...unknown[],
      ];
      expect(strings.join('?')).toContain('diario.consentimiento_vigente');
      expect(valores).toEqual([idUsuario]);
    },
  );

  it('mapea las filas a entradas y conserva el total', async () => {
    queryRaw.mockResolvedValue([
      {
        id_entrada: 'e1',
        contenido_texto: 'Texto',
        conteo_palabras: 1,
        codigo_estado: 'ANSIOSO',
        etiqueta_estado: 'Ansioso',
        nivel_deseo_consumo: 3,
        deseo_no_seguro: false,
        fecha_hora_registro: new Date('2026-11-28T20:50:12.000Z'),
        total: 7n,
      },
    ]);

    await expect(
      repository.listar(idUsuario, 1, 20, sinFiltros),
    ).resolves.toEqual({
      total: 7,
      items: [
        {
          id_entrada: 'e1',
          contenido_texto: 'Texto',
          conteo_palabras: 1,
          estado_emocional: { codigo_estado: 'ANSIOSO', etiqueta: 'Ansioso' },
          nivel_deseo_consumo: 3,
          deseo_no_seguro: false,
          fecha_hora_registro: '2026-11-28T20:50:12.000Z',
        },
      ],
    });
  });

  it.each([
    ['DR002', 'DIARIO_FILTRO_INVALIDO'],
    ['DR010', 'DIARIO_CONSULTA_INVALIDA'],
    ['XX000', 'DIARIO_HISTORIAL_NO_DISPONIBLE'],
  ])(
    'traduce el error %s de la función a %s con su causa',
    async (sqlstate, codigo) => {
      const causa = errorSql(sqlstate);
      queryRaw.mockRejectedValue(causa);

      const error = await repository
        .listar(idUsuario, 1, 20, sinFiltros)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HistorialDiarioException);
      expect(error).toMatchObject({ codigo, cause: causa });
    },
  );

  it.each([
    ['tieneConsentimiento', () => repository.tieneConsentimiento(idUsuario)],
    ['obtenerTamanoPagina', () => repository.obtenerTamanoPagina()],
  ])(
    'traduce un fallo técnico de %s a historial no disponible',
    async (_metodo, llamar) => {
      const causa = new Error('sin conexión');
      queryRaw.mockRejectedValue(causa);

      await expect(llamar()).rejects.toMatchObject({
        codigo: 'DIARIO_HISTORIAL_NO_DISPONIBLE',
        cause: causa,
      });
    },
  );
});
