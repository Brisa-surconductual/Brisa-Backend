import type {
  LogroCatalogo,
  ProgresoRepository,
} from '../../ports/progreso.repository';
import { ConsultarLogrosUseCase } from './consultar-logros.use-case';

const logro = (codigo: string, alcanzado: boolean): LogroCatalogo => ({
  codigo,
  nombre: codigo,
  descripcion: `Descripción ${codigo}`,
  alcanzado,
  fecha_cumplimiento: alcanzado ? '2026-12-10' : null,
  condicion: 'condición técnica',
});

describe('ConsultarLogrosUseCase', () => {
  const caso = (logros: LogroCatalogo[]) =>
    new ConsultarLogrosUseCase({
      catalogoLogros: jest.fn().mockResolvedValue(logros),
    } as unknown as ProgresoRepository);

  it('cuenta el catálogo y los alcanzados', async () => {
    const r = await caso([
      logro('LOG-01', true),
      logro('LOG-02', false),
      logro('LOG-03', true),
    ]).execute('u');
    expect(r.total_catalogo).toBe(3);
    expect(r.total_alcanzados).toBe(2);
  });

  it('muestra la condición solo de los logros alcanzados', async () => {
    const r = await caso([
      logro('LOG-01', true),
      logro('LOG-02', false),
    ]).execute('u');
    expect(r.logros.map((l) => [l.codigo, l.condicion])).toEqual([
      ['LOG-01', 'condición técnica'],
      ['LOG-02', null],
    ]);
  });

  it('un estudiante sin logros ve el catálogo completo en cero', async () => {
    const r = await caso([
      logro('LOG-01', false),
      logro('LOG-02', false),
    ]).execute('u');
    expect(r).toMatchObject({ total_catalogo: 2, total_alcanzados: 0 });
  });
});
