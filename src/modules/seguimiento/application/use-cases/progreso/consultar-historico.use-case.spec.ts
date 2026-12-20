import {
  MENSAJE_CIERRE_PENDIENTE,
  MENSAJE_UNIDAD_EN_CURSO,
} from '../../../domain/historico/historico-indicador';
import type { HistorialProgresoService } from '../../services/historial-progreso.service';
import type { UnidadesConsumoService } from '../../services/unidades-consumo.service';
import { ConsultarHistoricoUseCase } from './consultar-historico.use-case';

const unidad = (id: string, inicio: string, fin: string) => ({
  id_unidad_temporal: id,
  nombre_unidad: id,
  orden_unidad: 1,
  inicio,
  fin,
  // Cronograma de cohorte: empieza y termina a la medianoche de Colombia.
  inicio_instante: new Date(`${inicio}T00:00:00-05:00`),
  fin_instante: new Date(Date.parse(`${fin}T00:00:00-05:00`) + 86_400_000),
});

describe('ConsultarHistoricoUseCase (RF-76)', () => {
  const listarHistorial = jest.fn();
  const listarUnidades = jest.fn();
  const caso = new ConsultarHistoricoUseCase(
    { listar: listarHistorial } as unknown as HistorialProgresoService,
    { listar: listarUnidades } as unknown as UnidadesConsumoService,
  );

  beforeEach(() => {
    listarHistorial.mockReset().mockResolvedValue([]);
    listarUnidades
      .mockReset()
      .mockResolvedValue([
        unidad('pasada', '2026-11-16', '2026-11-22'),
        unidad('actual', '2026-11-23', '2026-11-29'),
        unidad('futura', '2026-11-30', '2026-12-06'),
      ]);
  });

  it('pide solo las unidades ya iniciadas del usuario de la sesión', async () => {
    const ahora = new Date('2026-11-25T15:00:00.000Z');
    const resultado = await caso.execute(
      'usuario',
      { indicador: 'ADHERENCIA' },
      ahora,
    );
    expect(listarUnidades).toHaveBeenCalledWith('usuario', ahora);
    expect(listarHistorial).toHaveBeenCalledWith('usuario', [
      'pasada',
      'actual',
    ]);
    expect(resultado.unidades).toEqual([]);
  });

  it('usa el día de Colombia: a las 03:00 UTC aún es el día anterior', async () => {
    await caso.execute(
      'usuario',
      { indicador: 'ADHERENCIA' },
      new Date('2026-11-23T03:00:00.000Z'),
    );
    expect(listarHistorial).toHaveBeenCalledWith('usuario', ['pasada']);
  });

  it('no trata como terminada la unidad que aún corre el día del cambio', async () => {
    const corte = new Date('2026-11-23T18:57:00-05:00');
    listarUnidades.mockResolvedValue([
      {
        ...unidad('pasada', '2026-11-16', '2026-11-22'),
        fin_instante: corte,
      },
      {
        ...unidad('actual', '2026-11-23', '2026-11-29'),
        inicio_instante: corte,
      },
    ]);
    listarHistorial.mockResolvedValue([
      {
        id_unidad_temporal: 'pasada',
        orden_unidad: 1,
        nombre_unidad: 'pasada',
        inicio: '2026-11-16',
        fin: '2026-11-22',
        cerrada: false,
        cronograma_vigente: true,
        adherencia: 50,
        estados_predominantes: [],
        distribucion: [],
      },
    ]);

    const antes = await caso.execute(
      'usuario',
      { indicador: 'ADHERENCIA' },
      new Date('2026-11-23T10:00:00-05:00'),
    );
    expect(listarHistorial).toHaveBeenLastCalledWith('usuario', ['pasada']);
    expect(antes.unidades[0].mensaje).toBe(MENSAJE_UNIDAD_EN_CURSO);

    const despues = await caso.execute(
      'usuario',
      { indicador: 'ADHERENCIA' },
      corte,
    );
    expect(despues.unidades[0].mensaje).toBe(MENSAJE_CIERRE_PENDIENTE);
  });
});
