import { EventEmitter2 } from '@nestjs/event-emitter';
import { ParametroSeguimientoError } from '../../../seguimiento/domain/exceptions/parametro-seguimiento.error';
import {
  ACTUALIZAR_PARAMETRO_SEGUIMIENTO,
  LISTAR_PARAMETROS_SEGUIMIENTO,
  OBTENER_PARAMETRO_SEGUIMIENTO,
} from '../../../seguimiento/application/ports/solicitudes-parametros-seguimiento';
import { ActualizarParametroSeguimientoUseCase } from '../../../seguimiento/application/use-cases/actualizar-parametro-seguimiento.use-case';
import { ConsultarParametrosSeguimientoUseCase } from '../../../seguimiento/application/use-cases/consultar-parametros-seguimiento.use-case';
import type { ParametroSeguimiento } from '../../../seguimiento/domain/parametros-seguimiento';
import type { ParametrosSeguimientoRepository } from '../../../seguimiento/domain/repositories/parametros-seguimiento.repository';
import { ParametrosSeguimientoListener } from '../../../seguimiento/infrastructure/messaging/parametros-seguimiento.listener';
import { UmbralesSeguimientoAdapter } from './umbrales-seguimiento.adapter';

describe('UmbralesSeguimientoAdapter (RF-79 y RF-136)', () => {
  const repositorio: jest.Mocked<ParametrosSeguimientoRepository> = {
    listar: jest.fn(),
    obtener: jest.fn(),
    actualizar: jest.fn(),
  };
  const listener = new ParametrosSeguimientoListener(
    new ConsultarParametrosSeguimientoUseCase(repositorio),
    new ActualizarParametroSeguimientoUseCase(repositorio),
  );
  const eventos = new EventEmitter2();
  eventos.on(LISTAR_PARAMETROS_SEGUIMIENTO, () => listener.listar());
  eventos.on(OBTENER_PARAMETRO_SEGUIMIENTO, (tipo: string) =>
    listener.obtener(tipo),
  );
  eventos.on(
    ACTUALIZAR_PARAMETRO_SEGUIMIENTO,
    (...args: Parameters<typeof listener.guardar>) => listener.guardar(...args),
  );
  const adaptador = new UmbralesSeguimientoAdapter(eventos);
  const actor = {
    id_usuario_administrativo: 'ec65d81c-e0da-4487-aba9-5ea4447b4893',
  };
  const anterior = [
    { nivel: 'INICIAL', min: 0, max: 25 },
    { nivel: 'EN_AVANCE', min: 25, max: 50 },
    { nivel: 'AVANZADO', min: 50, max: 75 },
    { nivel: 'COMPLETADO', min: 75, max: 100 },
  ];
  const vigente = anterior.map((rango) => ({
    ...rango,
    nivel: rango.nivel === 'COMPLETADO' ? 'CONSOLIDADO' : rango.nivel,
  })) as Extract<ParametroSeguimiento['valor'], unknown[]>;
  const parametro: ParametroSeguimiento = {
    tipo_parametro: 'CLASIFICACION_PROGRESO',
    valor: vigente,
    unidad_medida: 'porcentaje',
    fecha_actualizacion: new Date('2026-12-01T12:00:00Z'),
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('trata la ausencia de Seguimiento como un fallo de disponibilidad', async () => {
    await expect(
      new UmbralesSeguimientoAdapter(new EventEmitter2()).listarUmbrales(),
    ).rejects.toThrow(
      'La solicitud de parámetros requiere un consumidor de Seguimiento.',
    );
  });

  it('lista el nivel del contrato y adapta las unidades', async () => {
    repositorio.listar.mockResolvedValue([
      parametro,
      {
        ...parametro,
        tipo_parametro: 'PESOS_PROGRESO',
        valor: { consumo: 0.4, adherencia: 0.4, emocional: 0.2 },
        unidad_medida: 'proporción',
      },
    ]);
    await expect(adaptador.listarUmbrales()).resolves.toEqual([
      {
        tipo_umbral: parametro.tipo_parametro,
        valor: anterior,
        unidad_medida: 'porcentaje',
        fecha_actualizacion: '2026-12-01T12:00:00.000Z',
      },
      expect.objectContaining({
        tipo_umbral: 'PESOS_PROGRESO',
        unidad_medida: 'proporcion',
      }),
    ]);
    expect(vigente[3].nivel).toBe('CONSOLIDADO');
  });

  it('adapta el valor nuevo y el esperado y devuelve el no-op de M05', async () => {
    repositorio.actualizar.mockResolvedValue({
      ...parametro,
      valor_anterior: vigente,
      cambio_aplicado: false,
    });
    await expect(
      adaptador.actualizarUmbral(
        parametro.tipo_parametro,
        anterior,
        anterior,
        actor,
      ),
    ).resolves.toEqual({
      valor_anterior: anterior,
      valor_vigente: anterior,
      fecha_actualizacion: '2026-12-01T12:00:00.000Z',
      unidad_medida: 'porcentaje',
      cambio_aplicado: false,
    });
    expect(repositorio.actualizar.mock.calls).toEqual([
      [
        {
          tipo: parametro.tipo_parametro,
          valorNuevo: vigente,
          valorAnteriorEsperado: vigente,
          idAdministrativo: actor.id_usuario_administrativo,
        },
      ],
    ]);
  });

  it('rechaza tipos inexistentes y valores fuera del catálogo antes de persistir', async () => {
    await expect(adaptador.obtenerUmbral('OTRO')).resolves.toBeNull();
    await expect(
      adaptador.actualizarUmbral('OTRO', 1, 1, actor),
    ).rejects.toMatchObject({
      tipo: 'NO_ENCONTRADO',
      codigo: 'TIPO_UMBRAL_NO_EXISTE',
    });
    await expect(
      adaptador.actualizarUmbral('CRAVING_ELEVADO', 5, 3, actor),
    ).rejects.toMatchObject({
      tipo: 'SOLICITUD_INVALIDA',
      codigo: 'VALOR_UMBRAL_INVALIDO',
    });
    expect(repositorio.actualizar.mock.calls).toHaveLength(0);
  });

  it('propaga los rechazos de M05 con mensaje y causa', async () => {
    const cause = new ParametroSeguimientoError(
      'CONFLICTO_CONCURRENCIA_UMBRAL',
    );
    repositorio.actualizar.mockRejectedValue(cause);
    await expect(
      adaptador.actualizarUmbral('CRAVING_ELEVADO', 4, 3, actor),
    ).rejects.toMatchObject({
      tipo: 'CONFLICTO',
      codigo: cause.codigo,
      mensaje: cause.message,
      cause,
    });
  });
});
