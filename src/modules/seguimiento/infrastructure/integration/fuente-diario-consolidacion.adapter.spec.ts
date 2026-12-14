import type { ModuleRef } from '@nestjs/core';
import { DatosDiarioSeguimientoException } from '../../../diario/application/exceptions/datos-diario-seguimiento.exception';
import { FuenteDiarioRf51Adapter } from './fuentes-adherencia.adapter';

describe('FuenteDiarioRf51Adapter: entrada a consolidar (RF-54)', () => {
  const consultar = jest.fn();
  const adaptador = new FuenteDiarioRf51Adapter({
    get: () => ({ consultar }),
  } as unknown as ModuleRef);
  const entrada = {
    id_entrada: 'entrada-1',
    estado_emocional: 'ANSIOSO',
    version_catalogo_estado: 1,
    nivel_deseo_consumo: 4,
    deseo_no_seguro: false,
    fecha_hora_registro: '2026-12-05T13:42:00.000Z',
  };
  const respuesta = (entradas: unknown[]) => ({
    datos_estructurados: { entradas },
  });
  const pedir = () => adaptador.entradaParaConsolidar('usuario-1', 'entrada-1');

  beforeEach(() => consultar.mockReset());

  it('pide solo los datos estructurados de esa entrada', async () => {
    consultar.mockResolvedValue(
      respuesta([{ ...entrada, id_entrada: 'otra' }, entrada]),
    );

    await expect(pedir()).resolves.toEqual({ estado: 'DISPONIBLE', entrada });
    expect(consultar).toHaveBeenCalledWith({
      id_usuario: 'usuario-1',
      id_entrada: 'entrada-1',
      categorias_solicitadas: ['DATOS_ESTRUCTURADOS'],
    });
  });

  it('informa que la entrada no está disponible si M-02 no la entrega', async () => {
    consultar.mockResolvedValue(respuesta([]));

    await expect(pedir()).resolves.toEqual({ estado: 'NO_DISPONIBLE' });
  });

  it.each([
    'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
    'DIARIO_USUARIO_NO_ENCONTRADO',
  ] as const)('%s no se reintenta: es acceso denegado', async (codigo) => {
    consultar.mockRejectedValue(new DatosDiarioSeguimientoException(codigo));

    await expect(pedir()).resolves.toEqual({ estado: 'ACCESO_DENEGADO' });
  });

  it('propaga un fallo técnico para que se reintente', async () => {
    const fallo = new Error('sin conexión');
    consultar.mockRejectedValue(fallo);

    await expect(pedir()).rejects.toBe(fallo);
  });
});
