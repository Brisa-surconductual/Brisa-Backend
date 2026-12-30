import { PARAMETROS_POR_DEFECTO } from './parametros.policy';
import {
  causaVigencia,
  diaColombia,
  evaluarReglasEnvio,
  instanteIntervalo,
  limiteDia,
  ventanaHabilitada,
  vigenciaEvento,
} from './motor-envio.policy';

describe('Política temporal del motor de notificaciones', () => {
  const fecha = (s: string) => new Date(s);
  const p = PARAMETROS_POR_DEFECTO;

  it('el día cambia a las 05:00 UTC y el fin de semana inicia el sábado en Colombia', () => {
    expect(diaColombia(fecha('2026-12-19T04:59:59Z'))).toMatchObject({
      inicio: fecha('2026-12-18T05:00:00Z'),
      finDeSemana: false,
    });
    expect(diaColombia(fecha('2026-12-19T05:00:00Z'))).toMatchObject({
      inicio: fecha('2026-12-19T05:00:00Z'),
      finDeSemana: true,
    });
    expect(limiteDia(fecha('2026-12-19T05:00:00Z'), p)).toBe(3);
    expect(limiteDia(fecha('2026-12-19T04:59:59Z'), p)).toBe(2);
  });

  it('franjas inclusivas hasta el último segundo del minuto y próxima ventana', () => {
    const hasta = fecha('2026-12-20T05:00:00Z');
    expect(
      ventanaHabilitada(
        fecha('2026-12-19T16:59:59Z'),
        hasta,
        p.FRANJAS_HORARIAS,
      )?.momento,
    ).toBe('MANANA');
    expect(
      ventanaHabilitada(
        fecha('2026-12-19T17:00:00Z'),
        hasta,
        p.FRANJAS_HORARIAS,
      )?.momento,
    ).toBe('TARDE');
    expect(
      ventanaHabilitada(
        fecha('2026-12-19T09:00:00Z'),
        hasta,
        p.FRANJAS_HORARIAS,
      )?.fecha,
    ).toEqual(fecha('2026-12-19T12:00:00Z'));
    expect(
      ventanaHabilitada(
        fecha('2026-12-19T09:00:00Z'),
        fecha('2026-12-19T12:00:00Z'),
        p.FRANJAS_HORARIAS,
      ),
    ).toBeNull();
  });

  it('respeta franjas deshabilitadas en fin de semana y vigencia estricta', () => {
    const franjas = p.FRANJAS_HORARIAS.map((f) =>
      f.segmento === 'MANANA' ? { ...f, habilitada_fines_semana: false } : f,
    );
    expect(
      ventanaHabilitada(
        fecha('2026-12-19T12:00:00Z'),
        fecha('2026-12-19T18:00:00Z'),
        franjas,
      )?.fecha,
    ).toEqual(fecha('2026-12-19T17:00:00Z'));
    expect(
      ventanaHabilitada(
        fecha('2026-12-18T12:00:00Z'),
        fecha('2026-12-18T18:00:00Z'),
        franjas,
      )?.momento,
    ).toBe('MANANA');
  });

  it('vigencia desde el evento, racha no cruza de día y máximo de 24h', () => {
    const origen = fecha('2026-12-19T22:00:00Z');
    const generado = fecha('2026-12-19T23:00:00Z');
    expect(vigenciaEvento('PREVENCION_RECAIDA', origen, 4, generado)).toEqual(
      fecha('2026-12-20T02:00:00Z'),
    );
    expect(vigenciaEvento('RECORDATORIO_USO', origen, 6, generado)).toEqual(
      fecha('2026-12-20T04:00:00Z'),
    );
    expect(vigenciaEvento('RACHA_EN_PAUSA', origen, 12, generado)).toEqual(
      fecha('2026-12-20T05:00:00Z'),
    );
    expect(vigenciaEvento('MOTIVACIONAL', origen, 48, generado)).toEqual(
      fecha('2026-12-20T23:00:00Z'),
    );
    expect(causaVigencia(fecha('2026-12-20T23:00:00Z'), generado)).toBe(
      'BACKLOG_OBSOLETO',
    );
  });

  it('el intervalo se calcula desde la última entrega efectiva aun si cruza medianoche', () => {
    const ahora = fecha('2026-12-20T05:01:00Z');
    expect(instanteIntervalo(fecha('2026-12-20T04:00:00Z'), p, ahora)).toEqual(
      fecha('2026-12-20T07:00:00Z'),
    );
    expect(instanteIntervalo(null, p, ahora)).toEqual(ahora);
  });
});

describe('evaluarReglasEnvio (RF-87, RF-88, RF-89)', () => {
  const p = PARAMETROS_POR_DEFECTO;
  /** Lunes 4 de enero de 2027, 10:00 en Colombia. */
  const ahora = new Date('2027-01-04T15:00:00Z');
  const expira = new Date('2027-01-05T14:00:00Z');
  const haceHoras = (h: number) => new Date(ahora.getTime() - h * 3_600_000);
  const cupo = (cantidad: number, ultimaEntrega: Date | null = null) =>
    jest.fn().mockResolvedValue({ cantidad, ultimaEntrega });

  it('fuera de franja indica la próxima ventana y no consulta el cupo', async () => {
    const consultar = cupo(0);
    await expect(
      evaluarReglasEnvio(
        new Date('2027-01-04T11:00:00Z'),
        expira,
        p,
        consultar,
      ),
    ).resolves.toEqual({
      bloqueo: 'FRANJA_HORARIA',
      proximaVentana: new Date('2027-01-04T12:00:00Z'),
    });
    expect(consultar).not.toHaveBeenCalled();
  });

  it('sin ventana antes del vencimiento no indica próxima ventana', async () => {
    await expect(
      evaluarReglasEnvio(
        new Date('2027-01-04T11:00:00Z'),
        new Date('2027-01-04T11:30:00Z'),
        p,
        cupo(0),
      ),
    ).resolves.toEqual({ bloqueo: 'FRANJA_HORARIA', proximaVentana: null });
  });

  it('consulta el cupo con el día en Colombia y su límite', async () => {
    const consultar = cupo(0);
    await evaluarReglasEnvio(ahora, expira, p, consultar);
    expect(consultar).toHaveBeenCalledWith(diaColombia(ahora), 2);
  });

  it('el límite diario se evalúa antes que el intervalo', async () => {
    await expect(
      evaluarReglasEnvio(ahora, expira, p, cupo(2, haceHoras(1))),
    ).resolves.toEqual({ bloqueo: 'LIMITE_DIARIO', dia: diaColombia(ahora) });
  });

  it('indica desde cuándo se cumple el intervalo mínimo', async () => {
    await expect(
      evaluarReglasEnvio(ahora, expira, p, cupo(1, haceHoras(1))),
    ).resolves.toEqual({
      bloqueo: 'INTERVALO_MINIMO',
      disponibleEn: haceHoras(-2),
    });
  });

  it('sin bloqueo entrega el día y la ventana vigente', async () => {
    await expect(
      evaluarReglasEnvio(ahora, expira, p, cupo(1, haceHoras(3))),
    ).resolves.toEqual({
      bloqueo: null,
      dia: diaColombia(ahora),
      ventana: { fecha: ahora, momento: 'MANANA', finDeSemana: false },
    });
  });
});
