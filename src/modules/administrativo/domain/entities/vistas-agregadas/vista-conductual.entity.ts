import { NIVELES_PROGRESO } from '../../enums/nivel-progreso.enum';
import type { NivelProgreso } from '../../enums/nivel-progreso.enum';
import type { DatosVistaAgregada } from '../../results/vista-agregada';
import { conteo } from '../../value-objects/conteo-agregado.vo';
import { fechaAgregado } from '../../value-objects/fecha-agregado.vo';
import { esObjeto } from '../../value-objects/objeto-plano.vo';
import { tasaAgregada } from '../../value-objects/tasa-agregada.vo';

/** Indicadores conductuales agregados de una cohorte (RF-132). */
export interface DatosConductuales extends DatosVistaAgregada {
  total_usuarios_activos: number | null;
  distribucion_niveles_progreso:
    { nivel: NivelProgreso; total_usuarios: number | null }[] | null;
  /** Participantes que no usaron la aplicación en la unidad; no se cuentan como INICIAL. */
  total_sin_participacion?: number | null;
  tasa_adherencia_promedio: number | null;
  alertas_inactividad_pendientes: number | null;
  alertas_craving_pendientes: number | null;
}

function esNivel(valor: unknown): valor is NivelProgreso {
  return NIVELES_PROGRESO.some((nivel) => nivel === valor);
}

function distribucion(
  valor: unknown,
): DatosConductuales['distribucion_niveles_progreso'] {
  if (!Array.isArray(valor)) return null;

  const niveles: NonNullable<
    DatosConductuales['distribucion_niveles_progreso']
  > = [];
  for (const fila of valor as unknown[]) {
    if (!esObjeto(fila) || !esNivel(fila.nivel)) continue;
    niveles.push({
      nivel: fila.nivel,
      total_usuarios: conteo(fila.total_usuarios),
    });
  }
  return niveles.length > 0 || valor.length === 0 ? niveles : null;
}

/** Proyecta el snapshot externo a la lista blanca de indicadores conductuales. */
export function proyectarDatosConductuales(
  valor: unknown,
): DatosConductuales | null {
  if (!esObjeto(valor)) return null;

  const fecha = fechaAgregado(valor.fecha_actualizacion);
  if (!fecha) return null;

  return {
    total_usuarios_activos: conteo(valor.total_usuarios_activos),
    distribucion_niveles_progreso: distribucion(
      valor.distribucion_niveles_progreso,
    ),
    total_sin_participacion: conteo(valor.total_sin_participacion),
    tasa_adherencia_promedio: tasaAgregada(valor.tasa_adherencia_promedio),
    alertas_inactividad_pendientes: conteo(
      valor.alertas_inactividad_pendientes,
    ),
    alertas_craving_pendientes: conteo(valor.alertas_craving_pendientes),
    fecha_actualizacion: fecha,
  };
}
