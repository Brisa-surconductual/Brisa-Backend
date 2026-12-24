import type { Prisma } from '@prisma/client';
import type { SeguimientoIndividualRepository } from '../../../domain/repositories/seguimiento-individual.repository';
import type { ConsultaBitacoraNarrativaPort } from '../../../../gamificacion/application/ports/consulta-bitacora-narrativa.port';
import type { AuditoriaService } from '../../services/auditoria.service';
import { ConsultarHistorialNarrativoUseCase } from './consultar-historial-narrativo.use-case';

const CODIGO = 'P-7F3A91C2';
const ID = 'e0000000-0000-4000-8000-000000000003';
const ctx = { idUsuario: ID, idSesion: ID, direccionIp: '127.0.0.1' };
const filtro = { offset: 0, limit: 20 };
const pagina = { total: 0, offset: 0, limit: 20, registros: [] };

describe('ConsultarHistorialNarrativoUseCase (RF-119)', () => {
  const ejecutar = jest.fn(
    (
      _ctx: unknown,
      _accion: unknown,
      operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => operacion({} as Prisma.TransactionClient),
  );
  const buscarIdParticipante = jest.fn();
  const deEstudiante = jest.fn();
  const useCase = new ConsultarHistorialNarrativoUseCase(
    { deEstudiante } as unknown as ConsultaBitacoraNarrativaPort,
    { buscarIdParticipante } as unknown as SeguimientoIndividualRepository,
    { ejecutar } as unknown as AuditoriaService,
  );

  beforeEach(() => {
    ejecutar.mockClear();
    buscarIdParticipante.mockReset().mockResolvedValue(ID);
    deEstudiante.mockReset().mockResolvedValue(pagina);
  });

  it('consulta por el id del seudónimo y deja la consulta auditada', async () => {
    await expect(useCase.execute(ctx, CODIGO, filtro)).resolves.toEqual({
      codigo_participante: CODIGO,
      ...pagina,
    });
    expect(deEstudiante).toHaveBeenCalledWith(ID, filtro);
    expect(ejecutar).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        accion: 'CONSULTA_PARTICIPANTE',
        idParticipante: ID,
        detalle: {
          consulta: 'HISTORIAL_NARRATIVO',
          codigo_participante: CODIGO,
        },
      }),
      expect.any(Function),
    );
  });

  it('404 si el seudónimo no existe', async () => {
    buscarIdParticipante.mockResolvedValue(null);

    await expect(useCase.execute(ctx, CODIGO, filtro)).rejects.toMatchObject({
      codigo: 'PARTICIPANTE_NO_ENCONTRADO',
    });
    expect(deEstudiante).not.toHaveBeenCalled();
  });

  it('503 si M-06 no responde', async () => {
    deEstudiante.mockRejectedValue(new Error('caído'));

    await expect(useCase.execute(ctx, CODIGO, filtro)).rejects.toMatchObject({
      codigo: 'M06_NO_DISPONIBLE',
    });
  });
});
