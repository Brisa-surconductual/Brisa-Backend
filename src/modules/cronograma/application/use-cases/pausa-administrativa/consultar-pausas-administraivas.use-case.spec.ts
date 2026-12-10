import { CohorteParticipanteEnMemoria } from '../../../../../../test/support/cohorte-participante.fake';
import { UsuarioRepository } from '../../../../usuarios/domain/repositories/user.repository';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { ConsultarPausasAdministraivasUseCase } from './consultar-pausas-administraivas.use-case';

describe('ConsultarPausasAdministraivasUseCase', () => {
  const pausas = {
    listarPausasAdministrativas: jest.fn().mockResolvedValue([
      { id_pausa: 'p1', id_usuario: 'u1', id_usuario_administrativo: 'a1' },
      { id_pausa: 'p2', id_usuario: 'u1', id_usuario_administrativo: 'a1' },
      { id_pausa: 'p3', id_usuario: 'u2', id_usuario_administrativo: 'a1' },
    ]),
  } as unknown as PausaAdministrativaRepository;
  const usuarios = {
    buscarPorId: jest.fn((id: string) =>
      Promise.resolve({ id_usuario: id, correo: `${id}@usco.edu.co` }),
    ),
  } as unknown as UsuarioRepository;

  it('añade la cohorte del participante a cada pausa, en una sola consulta', async () => {
    const cohortes = new CohorteParticipanteEnMemoria({
      u1: { id_cohorte: 'c1', nombre_cohorte: 'Cohorte 2027-1' },
    });

    const resultado = await new ConsultarPausasAdministraivasUseCase(
      pausas,
      usuarios,
      cohortes,
    ).execute();

    expect(resultado.map((p) => p.cohorte)).toEqual([
      { idCohorte: 'c1', nombreCohorte: 'Cohorte 2027-1' },
      { idCohorte: 'c1', nombreCohorte: 'Cohorte 2027-1' },
      null,
    ]);
    expect(cohortes.consultas).toHaveLength(1);
  });
});
