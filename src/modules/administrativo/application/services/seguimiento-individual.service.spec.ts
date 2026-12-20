import { comoHttpException } from '../../../../../test/support/excepciones-http';
import type { Prisma } from '@prisma/client';
import { SeguimientoIndividualException } from '../exceptions/seguimiento-individual.exception';
import { SeguimientoIndividualService } from './seguimiento-individual.service';

describe('SeguimientoIndividualService', () => {
  const tx = {} as Prisma.TransactionClient;
  const buscarAlertasAtendidas = jest.fn<
    Promise<Map<string, Date>>,
    [Prisma.TransactionClient, string, string[]]
  >();
  const buscarAlertasAtendidasLote = jest.fn<
    Promise<Set<string>>,
    [Prisma.TransactionClient, string[], string[]]
  >();
  const ID_PARTICIPANTE = 'e0000000-0000-4000-8000-000000000003';
  const servicio = new SeguimientoIndividualService({
    buscarIdParticipante: jest.fn(),
    buscarAlertasAtendidas,
    buscarAlertasAtendidasLote,
  });

  beforeEach(() => {
    buscarAlertasAtendidas.mockReset().mockResolvedValue(new Map());
    buscarAlertasAtendidasLote.mockReset().mockResolvedValue(new Set());
  });

  describe('clasificarAlertasLote (RF-142)', () => {
    const OTRO = 'e0000000-0000-4000-8000-000000000004';
    const A1 = '1c9e7a2b-3d4f-4a5b-8c6d-7e8f9a0b1c2d';
    const A2 = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
    const A3 = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

    it('separa atendidas y no atendidas de todos los participantes con una sola consulta', async () => {
      buscarAlertasAtendidasLote.mockResolvedValue(
        new Set([`${ID_PARTICIPANTE}:${A2}`]),
      );
      const resultado = await servicio.clasificarAlertasLote(tx, [
        {
          id_participante: ID_PARTICIPANTE,
          alertas: [
            { id_alerta: A1, tipo_alerta: 'INACTIVIDAD' },
            {
              id_alerta: A2.toUpperCase(),
              tipo_alerta: 'CRAVING_ELEVADO',
              estado_resolucion: 'ACTIVA',
            },
          ],
        },
        {
          id_participante: OTRO,
          alertas: [
            {
              id_alerta: A3,
              tipo_alerta: 'INACTIVIDAD',
              estado_resolucion: 'EN_REVISION',
            },
          ],
        },
      ]);
      expect(buscarAlertasAtendidasLote).toHaveBeenCalledTimes(1);
      expect(buscarAlertasAtendidasLote).toHaveBeenCalledWith(
        tx,
        [ID_PARTICIPANTE, OTRO],
        [A1, A2.toUpperCase(), A3],
      );
      expect(resultado.get(ID_PARTICIPANTE)).toEqual({
        no_atendidas: [{ id_alerta: A1, tipo_alerta: 'INACTIVIDAD' }],
        atendidas: [
          expect.objectContaining({ tipo_alerta: 'CRAVING_ELEVADO' }),
        ],
        resueltas: [],
      });
      expect(resultado.get(OTRO)?.no_atendidas).toHaveLength(1);
    });

    it.each(['DESCARTADA', 'ATENDIDA'] as const)(
      'sin atención en M-8, descarta las alertas %s en M05',
      async (estado) => {
        const resultado = await servicio.clasificarAlertasLote(tx, [
          {
            id_participante: ID_PARTICIPANTE,
            alertas: [
              {
                id_alerta: A1,
                tipo_alerta: 'INACTIVIDAD',
                estado_resolucion: estado,
              },
            ],
          },
        ]);
        expect(resultado.get(ID_PARTICIPANTE)).toEqual({
          no_atendidas: [],
          atendidas: [],
          resueltas: [],
        });
      },
    );

    it('una alerta resuelta cuenta como atendida si se atendió y como resuelta si no', async () => {
      buscarAlertasAtendidasLote.mockResolvedValue(
        new Set([`${ID_PARTICIPANTE}:${A1}`]),
      );
      const resultado = await servicio.clasificarAlertasLote(tx, [
        {
          id_participante: ID_PARTICIPANTE,
          alertas: [A1, A2].map((id_alerta) => ({
            id_alerta,
            tipo_alerta: 'INACTIVIDAD' as const,
            estado_resolucion: 'RESUELTA' as const,
          })),
        },
      ]);
      expect(resultado.get(ID_PARTICIPANTE)).toMatchObject({
        no_atendidas: [],
        atendidas: [{ id_alerta: A1 }],
        resueltas: [{ id_alerta: A2 }],
      });
    });

    it('la atención de otro participante no cuenta (aislamiento)', async () => {
      buscarAlertasAtendidasLote.mockResolvedValue(new Set([`${OTRO}:${A1}`]));
      const resultado = await servicio.clasificarAlertasLote(tx, [
        {
          id_participante: ID_PARTICIPANTE,
          alertas: [{ id_alerta: A1, tipo_alerta: 'INACTIVIDAD' }],
        },
      ]);
      expect(resultado.get(ID_PARTICIPANTE)?.no_atendidas).toHaveLength(1);
    });
  });

  describe('validarPertenencia', () => {
    it('acepta datos del participante solicitado', () => {
      expect(() =>
        servicio.validarPertenencia('P-7F3A91C2', 'P-7F3A91C2'),
      ).not.toThrow();
    });

    it('lanza 409 INCONSISTENCIA_PARTICIPANTE si M05 devuelve otro participante', () => {
      const error = (() => {
        try {
          servicio.validarPertenencia('P-00000000', 'P-7F3A91C2');
        } catch (e) {
          return e as SeguimientoIndividualException;
        }
      })();
      expect(error).toBeInstanceOf(SeguimientoIndividualException);
      expect(comoHttpException(error)?.getStatus()).toBe(409);
      expect(comoHttpException(error)?.getResponse()).toEqual({
        status: 409,
        codigo: 'INCONSISTENCIA_PARTICIPANTE',
        mensaje: 'No fue posible mostrar la información solicitada.',
      });
    });
  });

  describe('resolverEstados', () => {
    it('prioridad 1: ATENDIDA si la alerta figura en alertas_gestion_admin', async () => {
      buscarAlertasAtendidas.mockResolvedValue(
        new Map([['a1', new Date('2026-11-13T09:00:00Z')]]),
      );

      const [alerta] = await servicio.resolverEstados(tx, ID_PARTICIPANTE, [
        {
          id_alerta: 'a1',
          estado_resolucion: 'ACTIVA',
          fecha_resolucion: null,
        },
      ]);

      expect(alerta).toEqual({
        id_alerta: 'a1',
        estado_resolucion: 'ATENDIDA',
        fecha_resolucion: '2026-11-13T09:00:00.000Z',
      });
    });

    it('prioridad 2: el estado de M05 si no está en la tabla local', async () => {
      const [alerta] = await servicio.resolverEstados(tx, ID_PARTICIPANTE, [
        {
          id_alerta: 'a2',
          estado_resolucion: 'RESUELTA',
          fecha_resolucion: '2026-11-15T10:00:00Z',
        },
      ]);

      expect(alerta).toMatchObject({
        estado_resolucion: 'RESUELTA',
        fecha_resolucion: '2026-11-15T10:00:00Z',
      });
    });

    it('prioridad 3: ACTIVA si M05 no informa estado', async () => {
      const [alerta] = await servicio.resolverEstados(tx, ID_PARTICIPANTE, [
        { id_alerta: 'a3' },
      ]);

      expect(alerta).toEqual({
        id_alerta: 'a3',
        estado_resolucion: 'ACTIVA',
        fecha_resolucion: null,
      });
    });

    it('consulta la tabla local una sola vez con todos los ids y conserva los demás campos', async () => {
      buscarAlertasAtendidas.mockResolvedValue(
        new Map([['a2', new Date('2026-11-20T00:00:00Z')]]),
      );

      const alertas = await servicio.resolverEstados(tx, ID_PARTICIPANTE, [
        { id_alerta: 'a1', tipo_alerta: 'INACTIVIDAD' },
        { id_alerta: 'a2', tipo_alerta: 'CRAVING_ELEVADO' },
      ]);

      expect(buscarAlertasAtendidas).toHaveBeenCalledTimes(1);
      expect(buscarAlertasAtendidas).toHaveBeenCalledWith(tx, ID_PARTICIPANTE, [
        'a1',
        'a2',
      ]);
      expect(alertas.map((a) => [a.tipo_alerta, a.estado_resolucion])).toEqual([
        ['INACTIVIDAD', 'ACTIVA'],
        ['CRAVING_ELEVADO', 'ATENDIDA'],
      ]);
    });

    it('no consulta la tabla local si no hay alertas', async () => {
      await expect(
        servicio.resolverEstados(tx, ID_PARTICIPANTE, []),
      ).resolves.toEqual([]);
      expect(buscarAlertasAtendidas).not.toHaveBeenCalled();
    });
  });

  describe('estaAtendida', () => {
    it('consulta solo las alertas del participante', async () => {
      buscarAlertasAtendidas.mockResolvedValue(
        new Map([['a1', new Date('2026-11-13T09:00:00Z')]]),
      );
      await expect(
        servicio.estaAtendida(tx, ID_PARTICIPANTE, 'a1'),
      ).resolves.toBe(true);
      await expect(
        servicio.estaAtendida(tx, ID_PARTICIPANTE, 'a2'),
      ).resolves.toBe(false);
      expect(buscarAlertasAtendidas).toHaveBeenCalledWith(tx, ID_PARTICIPANTE, [
        'a2',
      ]);
    });
  });
});
