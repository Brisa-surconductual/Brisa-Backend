import { AtrasoRespuesta } from '../../domain/policies/atraso-respuesta.policy';
import { ClasificarAtrasoRespuestasService } from './clasificar-atraso-respuestas.service';

const inicio = Date.parse('2026-11-02T00:00:00-05:00');
const DIA = 86_400_000;

const registro = (id: string, idNodo: string, capturada: string) => ({
  idInteraccion: id,
  idNodo,
  timestampInteraccion: new Date(capturada),
});

function preparar(
  opciones: {
    idUnidad?: string | null;
    /** Días que las pausas corren las aperturas desde el segundo día. */
    pausa?: number;
  } = {},
) {
  const { idUnidad = 'unidad', pausa = 0 } = opciones;
  const aperturaDia = jest.fn((_u: string, _n: string, dia: number) =>
    Promise.resolve(new Date(inicio + (dia - 1 + (dia > 1 ? pausa : 0)) * DIA)),
  );
  const buscar = jest.fn().mockResolvedValue({ dias: 7 });
  const arboles = {
    obtenerFlujo: jest.fn().mockResolvedValue({ idUnidadTemporal: idUnidad }),
    buscarNodosPorIds: jest.fn().mockResolvedValue([
      { idNodo: 'lunes', diaUnidad: 1 },
      { idNodo: 'jueves', diaUnidad: 4 },
      { idNodo: 'sin-dia', diaUnidad: null },
    ]),
  };
  const servicio = new ClasificarAtrasoRespuestasService(
    arboles as never,
    { aperturaDia, buscar } as never,
  );
  return { servicio, aperturaDia };
}

const sesion = { idUsuario: 'u', idFlujoConversacional: 'flujo' };

describe('ClasificarAtrasoRespuestasService', () => {
  it('compara cada respuesta con el día de su pregunta y con el fin de la unidad', async () => {
    const { servicio } = preparar();

    await expect(
      servicio.clasificar(sesion, [
        registro('a', 'lunes', '2026-11-02T20:00:00-05:00'),
        registro('b', 'lunes', '2026-11-06T08:00:00-05:00'),
        registro('c', 'jueves', '2026-11-12T08:00:00-05:00'),
      ]),
    ).resolves.toEqual(
      new Map([
        ['a', AtrasoRespuesta.A_TIEMPO],
        ['b', AtrasoRespuesta.ATRASADA_EN_UNIDAD],
        ['c', AtrasoRespuesta.UNIDAD_TERMINADA],
      ]),
    );
  });

  it('las pausas del estudiante alargan el día de la pregunta', async () => {
    const { servicio } = preparar({ pausa: 3 });

    await expect(
      servicio.clasificar(sesion, [
        registro('a', 'lunes', '2026-11-04T08:00:00-05:00'),
      ]),
    ).resolves.toEqual(new Map([['a', AtrasoRespuesta.A_TIEMPO]]));
  });

  it('un nodo sin día asignado no se clasifica', async () => {
    const { servicio } = preparar();

    await expect(
      servicio.clasificar(sesion, [
        registro('a', 'sin-dia', '2026-11-20T08:00:00-05:00'),
      ]),
    ).resolves.toEqual(new Map());
  });

  it.each([
    ['un flujo sin unidad, como el SOS', preparar({ idUnidad: null }), sesion],
    [
      'una sesión sin flujo',
      preparar(),
      { idUsuario: 'u', idFlujoConversacional: null },
    ],
  ])('no clasifica %s', async (_caso, { servicio, aperturaDia }, datos) => {
    await expect(
      servicio.clasificar(datos, [
        registro('a', 'lunes', '2026-11-20T08:00:00-05:00'),
      ]),
    ).resolves.toEqual(new Map());
    expect(aperturaDia).not.toHaveBeenCalled();
  });
});
