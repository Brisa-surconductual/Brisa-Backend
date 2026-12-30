import type {
  FranjaHoraria,
  ParametrosNotificacion,
  SegmentoFranja,
} from '../parametros.types';
import type { TipoMensaje } from '../mensajes.types';
import type { ResumenCupoMotor } from '../motor-envio.types';

const HORA_MS = 3600000;
const DIA_MS = 24 * HORA_MS;
const DESFASE = 5 * HORA_MS;

export function diaColombia(ahora: Date) {
  const local = new Date(ahora.getTime() - DESFASE);
  const dia = local.getUTCDay();
  const inicio = new Date(
    Math.floor(local.getTime() / DIA_MS) * DIA_MS + DESFASE,
  );
  return {
    inicio,
    fin: new Date(inicio.getTime() + DIA_MS),
    finDeSemana: dia === 0 || dia === 6,
  };
}

function minutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

function habilitada(franja: FranjaHoraria, finDeSemana: boolean): boolean {
  return finDeSemana
    ? franja.habilitada_fines_semana
    : franja.habilitada_dias_habiles;
}

/** Las franjas incluyen todo el minuto de cierre; RF-89 usa HH:MM. */
export function ventanaHabilitada(
  desde: Date,
  hasta: Date,
  franjas: FranjaHoraria[],
): { fecha: Date; momento: SegmentoFranja; finDeSemana: boolean } | null {
  const ordenadas = [...franjas].sort((a, b) =>
    a.hora_inicio.localeCompare(b.hora_inicio),
  );
  for (
    let dia = diaColombia(desde);
    dia.inicio < hasta;
    dia = diaColombia(dia.fin)
  ) {
    for (const franja of ordenadas) {
      if (!habilitada(franja, dia.finDeSemana)) continue;
      const inicio = dia.inicio.getTime() + minutos(franja.hora_inicio) * 60000;
      const fin = dia.inicio.getTime() + (minutos(franja.hora_fin) + 1) * 60000;
      const instante = Math.max(inicio, desde.getTime());
      if (instante < fin && instante < hasta.getTime()) {
        return {
          fecha: new Date(instante),
          momento: franja.segmento,
          finDeSemana: dia.finDeSemana,
        };
      }
    }
  }
  return null;
}

export function vigenciaEvento(
  tipo: TipoMensaje,
  ocurrido: Date,
  horas: number,
  generado: Date,
): Date {
  const individual = ocurrido.getTime() + horas * HORA_MS;
  const finRacha =
    tipo === 'RACHA_EN_PAUSA' ? diaColombia(ocurrido).fin.getTime() : Infinity;
  return new Date(Math.min(individual, finRacha, generado.getTime() + DIA_MS));
}

export function limiteDia(
  ahora: Date,
  parametros: ParametrosNotificacion,
): number {
  return diaColombia(ahora).finDeSemana
    ? parametros.LIMITE_DIARIO.fines_semana
    : parametros.LIMITE_DIARIO.dias_habiles;
}

export function instanteIntervalo(
  ultima: Date | null,
  parametros: ParametrosNotificacion,
  ahora: Date,
): Date {
  return new Date(
    Math.max(
      ahora.getTime(),
      (ultima?.getTime() ?? -Infinity) +
        parametros.INTERVALO_MINIMO.horas * HORA_MS,
    ),
  );
}

export type EvaluacionReglasEnvio =
  | { bloqueo: 'FRANJA_HORARIA'; proximaVentana: Date | null }
  | { bloqueo: 'LIMITE_DIARIO'; dia: ReturnType<typeof diaColombia> }
  | { bloqueo: 'INTERVALO_MINIMO'; disponibleEn: Date }
  | {
      bloqueo: null;
      dia: ReturnType<typeof diaColombia>;
      ventana: NonNullable<ReturnType<typeof ventanaHabilitada>>;
    };

/**
 * Franja (RF-89), límite diario (RF-87) e intervalo mínimo (RF-88), en ese
 * orden. El cupo solo se consulta si la franja permite enviar.
 */
export async function evaluarReglasEnvio(
  ahora: Date,
  expira: Date,
  parametros: ParametrosNotificacion,
  consultarCupo: (
    dia: ReturnType<typeof diaColombia>,
    limite: number,
  ) => Promise<ResumenCupoMotor>,
): Promise<EvaluacionReglasEnvio> {
  const ventana = ventanaHabilitada(ahora, expira, parametros.FRANJAS_HORARIAS);
  if (!ventana || ventana.fecha > ahora)
    return {
      bloqueo: 'FRANJA_HORARIA',
      proximaVentana: ventana?.fecha ?? null,
    };
  const dia = diaColombia(ahora);
  const limite = limiteDia(ahora, parametros);
  const cupo = await consultarCupo(dia, limite);
  if (cupo.cantidad >= limite) return { bloqueo: 'LIMITE_DIARIO', dia };
  const disponibleEn = instanteIntervalo(cupo.ultimaEntrega, parametros, ahora);
  if (disponibleEn > ahora)
    return { bloqueo: 'INTERVALO_MINIMO', disponibleEn };
  return { bloqueo: null, dia, ventana };
}

export function causaVigencia(
  ahora: Date,
  creado: Date,
): 'BACKLOG_OBSOLETO' | 'TTL_SUPERADO' {
  return ahora.getTime() - creado.getTime() >= DIA_MS
    ? 'BACKLOG_OBSOLETO'
    : 'TTL_SUPERADO';
}
