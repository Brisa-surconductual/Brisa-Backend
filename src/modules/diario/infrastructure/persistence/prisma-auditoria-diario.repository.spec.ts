import { PrismaAuditoriaDiarioRepository } from './prisma-auditoria-diario.repository';

describe('PrismaAuditoriaDiarioRepository (RF-47 / RF-48)', () => {
  const actor = '3d60816b-945b-4f85-91d3-5bfa1656e111';
  const objetivo = '3d60816b-945b-4f85-91d3-5bfa1656e222';
  const executeRaw = jest.fn<Promise<number>, unknown[]>();
  const repository = new PrismaAuditoriaDiarioRepository({
    $executeRaw: executeRaw,
  } as never);

  beforeEach(() => {
    jest.resetAllMocks();
    executeRaw.mockResolvedValue(1);
  });

  it.each([
    ['con el UUID objetivo', objetivo],
    ['sin objetivo', null],
  ])(
    'registra el intento de acceso ajeno %s y el módulo M-02',
    async (_caso, idObjetivo) => {
      await repository.registrarIntentoAccesoAjeno(actor, idObjetivo);

      const [strings, ...valores] = executeRaw.mock.calls[0] as [
        TemplateStringsArray,
        ...unknown[],
      ];
      const sql = strings.join('?');
      expect(sql).toContain("'INTENTO_ACCESO_AJENO'");
      expect(sql).toContain('id_usuario');
      expect(sql).toContain("jsonb_build_object('modulo', 'M-02')");
      expect(valores).toEqual([actor, idObjetivo]);
    },
  );
});
