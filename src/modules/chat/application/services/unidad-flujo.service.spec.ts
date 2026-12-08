import { ModalidadConversacional } from '../../domain/enums/modalidad-conversacional-enum';
import { FlujoConversacional } from '../../domain/entities/flujo/flujo-conversacional.entity';
import { unidadFlujoPrueba } from '../support/testing/unidad-flujo.fixture';

describe('UnidadFlujoService (RF-25)', () => {
  const flujo = FlujoConversacional.crearSinPerfil(
    'Semana 1',
    ModalidadConversacional.GRUPAL,
    1,
    'actor',
    'unidad-1',
  );
  const servicio = unidadFlujoPrueba({ dias: 5, contenidos: ['c-1'] });

  it.each([1, 5])('admite el día %i de una unidad de 5 días', async (dia) => {
    await expect(
      servicio.validarNodo(flujo, { diaUnidad: dia, idContenido: 'c-1' }),
    ).resolves.toBeUndefined();
  });

  it('rechaza un día posterior al último de la unidad', async () => {
    await expect(
      servicio.validarNodo(flujo, { diaUnidad: 6 }),
    ).rejects.toMatchObject({
      codigo: 'DIA_UNIDAD_FUERA_DE_RANGO',
      detalles: { dias_unidad: 5 },
    });
  });

  it('rechaza un contenido que no es de la unidad o no tiene recursos del chat', async () => {
    await expect(
      servicio.validarNodo(flujo, { idContenido: 'c-2' }),
    ).rejects.toMatchObject({ codigo: 'CONTENIDO_FUERA_DE_UNIDAD' });
  });

  it('la nueva versión conserva la unidad', () => {
    expect(flujo.idUnidadTemporal).toBe('unidad-1');
    expect(flujo.archivar(new Date()).idUnidadTemporal).toBe('unidad-1');
  });
});
