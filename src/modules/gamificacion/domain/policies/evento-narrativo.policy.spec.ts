import { TipoEventoNarrativo } from '../enums/tipo-evento-narrativo.enum';
import {
  crearRegistroBitacora,
  type EventoNarrativo,
} from './evento-narrativo.policy';

const ID = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';
const base: EventoNarrativo = {
  id_evento: ID,
  tipo_evento: TipoEventoNarrativo.AVANCE_CAPITULO,
  id_usuario: ID,
  id_recurso_narrativo: ID,
  estado_anterior: { capitulo_activo: ID },
  estado_nuevo: { capitulo_activo: ID, fase: 'DESARROLLO' },
  marca_temporal: '2026-12-19T15:00:00.000Z',
  id_sesion: ID,
};

const codigoDe = (evento: unknown): string | undefined => {
  try {
    crearRegistroBitacora(evento as EventoNarrativo);
    return undefined;
  } catch (error) {
    return (error as { codigo?: string }).codigo;
  }
};

describe('crearRegistroBitacora (RF-119)', () => {
  it('arma el registro con los datos del contrato', () => {
    expect(crearRegistroBitacora(base).datos).toMatchObject({
      idRegistro: ID,
      tipoEvento: 'AVANCE_CAPITULO',
      idUsuario: ID,
      idRecursoNarrativo: ID,
      estadoNuevo: { capitulo_activo: ID, fase: 'DESARROLLO' },
      marcaTemporal: new Date('2026-12-19T15:00:00.000Z'),
      idSesion: ID,
    });
  });

  it('genera el id y deja vacíos los opcionales', () => {
    const { datos } = crearRegistroBitacora({
      tipo_evento: TipoEventoNarrativo.ACTIVACION_MODULO,
      id_usuario: ID,
      marca_temporal: base.marca_temporal,
    });
    expect(datos.idRegistro).toMatch(/^[0-9a-f-]{36}$/);
    expect(datos).toMatchObject({
      idRecursoNarrativo: null,
      estadoAnterior: null,
      estadoNuevo: null,
      idSesion: null,
    });
  });

  it('rechaza un tipo que no está en el catálogo', () => {
    expect(codigoDe({ ...base, tipo_evento: 'OTRO' })).toBe(
      'TIPO_EVENTO_NO_PERMITIDO',
    );
  });

  it.each([
    ['sin id_usuario', { id_usuario: undefined }],
    ['con id_usuario que no es UUID', { id_usuario: 'ana' }],
    ['sin marca_temporal', { marca_temporal: undefined }],
    ['con una fecha inválida', { marca_temporal: 'ayer' }],
    ['de avance sin recurso', { id_recurso_narrativo: null }],
    ['con id_sesion que no es UUID', { id_sesion: 'x' }],
    ['con id_evento que no es UUID', { id_evento: '1' }],
  ])('rechaza un evento %s', (_caso, cambio) => {
    expect(codigoDe({ ...base, ...cambio })).toBe('EVENTO_INCOMPLETO');
  });

  it.each([
    ['un campo desconocido', { nota: 'texto del estudiante' }],
    ['texto libre en un campo permitido', { fase: 'me siento mal' }],
    ['un campo de otro tipo de evento', { version: 2 }],
    ['una lista', ['DESARROLLO']],
    ['un objeto anidado', { capitulo_activo: { id: ID } }],
  ])('rechaza un estado con %s', (_caso, estado) => {
    expect(codigoDe({ ...base, estado_nuevo: estado })).toBe(
      'ESTADO_NO_PERMITIDO',
    );
  });
});
