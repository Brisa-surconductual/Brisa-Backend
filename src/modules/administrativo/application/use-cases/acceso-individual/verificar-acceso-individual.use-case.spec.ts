import type { Prisma } from '@prisma/client';
import { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import type { ConfiguracionAccesoIndividualRepository } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { PermisosIndividualesRepository } from '../../../domain/repositories/permisos-individuales.repository';
import type { BitacoraRepository } from '../../ports/auditoria.port';
import { VerificarAccesoIndividualUseCase } from './verificar-acceso-individual.use-case';

describe('VerificarAccesoIndividualUseCase', () => {
  const tx = {} as Prisma.TransactionClient;
  const participante = { codigo: 'P-7F3A91C2' };
  const obtener = jest.fn();
  const tieneVigente = jest.fn();
  const useCase = new VerificarAccesoIndividualUseCase(
    { obtener } as unknown as ConfiguracionAccesoIndividualRepository,
    { tieneVigente } as unknown as PermisosIndividualesRepository,
    {
      enTransaccion: (op: (t: typeof tx) => unknown) => op(tx),
    } as unknown as BitacoraRepository,
  );
  const verificar = (
    rol: Rol,
    quien: typeof participante | null = participante,
  ) => useCase.execute('id-usuario', rol, quien, 'ACCESO_INDIVIDUAL');

  beforeEach(() => {
    jest.resetAllMocks();
    obtener.mockResolvedValue({ modalidad: 'POR_PERMISO' });
    tieneVigente.mockResolvedValue(false);
  });

  it('en ABIERTA el administrativo pasa sin consultar permisos (R2)', async () => {
    obtener.mockResolvedValue({ modalidad: 'ABIERTA' });
    await expect(verificar(Rol.ADMINISTRATIVO)).resolves.toEqual({
      permitido: true,
      modalidad: 'ABIERTA',
    });
    expect(tieneVigente).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'en POR_PERMISO decide el permiso vigente = %s (R3)',
    async (vigente) => {
      tieneVigente.mockResolvedValue(vigente);
      await expect(verificar(Rol.ADMINISTRATIVO)).resolves.toEqual({
        permitido: vigente,
        modalidad: 'POR_PERMISO',
      });
      expect(tieneVigente).toHaveBeenCalledWith(
        tx,
        'id-usuario',
        participante,
        'ACCESO_INDIVIDUAL',
      );
    },
  );

  it('en POR_PERMISO niega si la ruta no identifica participante', async () => {
    await expect(verificar(Rol.ADMINISTRATIVO, null)).resolves.toMatchObject({
      permitido: false,
    });
    expect(tieneVigente).not.toHaveBeenCalled();
  });

  it.each([
    [Rol.COORDINADOR_PSI, true],
    [Rol.ESTUDIANTE, false],
  ])(
    '%s: permitido = %s sin consultar permisos (R4)',
    async (rol, esperado) => {
      await expect(verificar(rol)).resolves.toMatchObject({
        permitido: esperado,
        modalidad: 'POR_PERMISO',
      });
      expect(tieneVigente).not.toHaveBeenCalled();
    },
  );
});
