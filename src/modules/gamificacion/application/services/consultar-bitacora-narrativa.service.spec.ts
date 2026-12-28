import { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import type { BitacoraNarrativaRepository } from '../../domain/repositories/bitacora-narrativa.repository';
import { ConsultarBitacoraNarrativaService } from './consultar-bitacora-narrativa.service';

const ANA = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';
const fecha = new Date('2026-12-19T15:00:00.000Z');
const registro = new RegistroBitacora({
  idRegistro: ANA,
  tipoEvento: TipoEventoNarrativo.CAMBIO_ETAPA,
  idUsuario: ANA,
  idRecursoNarrativo: null,
  estadoAnterior: { etapa: 'SEMILLA' },
  estadoNuevo: { etapa: 'BROTE' },
  idSesion: ANA,
  marcaTemporal: fecha,
  fechaRegistro: fecha,
});
const filtro = { offset: 0, limit: 20 };

describe('ConsultarBitacoraNarrativaService (RF-119)', () => {
  const pagina = () => Promise.resolve({ total: 1, registros: [registro] });
  const listarDeEstudiante = jest.fn(pagina);
  const listarGestionBrisa = jest.fn(pagina);
  const servicio = new ConsultarBitacoraNarrativaService({
    listarDeEstudiante,
    listarGestionBrisa,
  } as unknown as BitacoraNarrativaRepository);
  const esperado = {
    total: 1,
    offset: 0,
    limit: 20,
    registros: [
      {
        id_evento: ANA,
        tipo_evento: 'CAMBIO_ETAPA',
        id_recurso_narrativo: null,
        estado_anterior: { etapa: 'SEMILLA' },
        estado_nuevo: { etapa: 'BROTE' },
        marca_temporal: '2026-12-19T15:00:00.000Z',
      },
    ],
  };

  it('entrega el historial sin id_usuario ni id_sesion', async () => {
    await expect(servicio.deEstudiante(ANA, filtro)).resolves.toEqual(esperado);
    expect(listarDeEstudiante).toHaveBeenCalledWith(ANA, filtro);
  });

  it('entrega los cambios de Brisa', async () => {
    await expect(servicio.deGestionBrisa(filtro)).resolves.toEqual(esperado);
  });
});
