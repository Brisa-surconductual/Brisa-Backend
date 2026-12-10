import { CohorteParticipanteEnMemoria } from '../../../../../test/support/cohorte-participante.fake';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { BuscarUsuariosUseCase } from './buscar-usuario.use-case';

describe('BuscarUsuariosUseCase', () => {
  const repository = {
    buscarPorTermino: jest.fn().mockResolvedValue([
      { id_usuario: 'u1', correo: 'ana@usco.edu.co' },
      { id_usuario: 'u2', correo: 'luis@usco.edu.co' },
    ]),
  } as unknown as UsuarioRepository;

  it('añade la cohorte de cada participante con una sola consulta', async () => {
    const cohortes = new CohorteParticipanteEnMemoria({
      u1: { id_cohorte: 'c1', nombre_cohorte: 'Cohorte 2027-1' },
    });

    await expect(
      new BuscarUsuariosUseCase(repository, cohortes).execute('usco'),
    ).resolves.toEqual([
      {
        idUsuario: 'u1',
        correoElectronico: 'ana@usco.edu.co',
        cohorte: { idCohorte: 'c1', nombreCohorte: 'Cohorte 2027-1' },
      },
      {
        idUsuario: 'u2',
        correoElectronico: 'luis@usco.edu.co',
        cohorte: null,
      },
    ]);
    expect(cohortes.consultas).toEqual([['u1', 'u2']]);
  });
});
