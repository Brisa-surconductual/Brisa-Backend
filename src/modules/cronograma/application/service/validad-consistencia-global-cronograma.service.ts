import { ReglaOperacionCronogramaException } from '../exceptions/errores-operacion-cronograma';
import { EstadoCronograma } from '../../domain/enums/estado-cronograma.enum';
import { Injectable } from '@nestjs/common';
import { EstructuraActivacionCronograma } from '../../domain/repositories/activacion-cronograma.repository';
import { CronogramaSinUnidadesTemporalesException } from '../../domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { CronogramaSinContenidoProgramadoException } from '../../domain/exeption/cronograma/cronograma-sin-contenido-programado.exeption';
import { UnidadesTemporalesNoContinuasException } from '../../domain/exeption/unidades-temporales/unidades-temporales-no-continuas.exception';
import {
  NodosFueraDeUnidadException,
  UnidadesSinFlujoPublicadoException,
} from '../../domain/exeption/unidades-temporales/conversacion-de-unidad.exception';
import {
  buscarRupturaContinuidad,
  diasDeUnidad,
} from '../../domain/policies/continuidad-unidades-temporales.policy';

const MS_POR_DIA = 24 * 60 * 60 * 1000;

@Injectable()
export class ValidarConsistenciaCronogramaService {
  validar({ cronograma, unidades }: EstructuraActivacionCronograma): void {
    if (cronograma.estado !== EstadoCronograma.INACTIVO) {
      throw new ReglaOperacionCronogramaException(
        'CONFLICTO',
        'El cronograma ya se encuentra en estado activo.',
        'CRONOGRAMA_YA_ACTIVO',
      );
    }
    if (unidades.length === 0)
      throw new CronogramaSinUnidadesTemporalesException();
    const ordenesUnidad = new Set<number>();
    let contenidos = 0;
    const ordenadas = [...unidades].sort(
      (a, b) => +a.fecha_inicio - +b.fecha_inicio,
    );
    for (let i = 0; i < ordenadas.length; i++) {
      const unidad = ordenadas[i];
      if (!(unidad.fecha_inicio < unidad.fecha_fin)) {
        throw new ReglaOperacionCronogramaException(
          'SOLICITUD_INVALIDA',
          'La fecha de inicio de la unidad temporal debe ser menor que la fecha de fin.',
          'RANGO_UNIDAD_INVALIDO',
        );
      }
      if (i > 0 && ordenadas[i - 1].fecha_fin >= unidad.fecha_inicio) {
        throw new ReglaOperacionCronogramaException(
          'CONFLICTO',
          'Existen unidades temporales con fechas solapadas. Verifique la planificación.',
          'UNIDADES_SOLAPADAS',
        );
      }
      if (ordenesUnidad.has(unidad.orden_unidad)) {
        throw new ReglaOperacionCronogramaException(
          'CONFLICTO',
          'El orden de la unidad temporal ya se encuentra definido en el cronograma.',
          'ORDEN_UNIDAD_DUPLICADO',
        );
      }
      ordenesUnidad.add(unidad.orden_unidad);
      // La secuencia existente es (orden_unidad, orden_contenido).
      const ordenesContenido = new Set<number>();
      for (const contenido of unidad.contenidos_cronograma) {
        const recursos = contenido.contenidos.recursos_contenido;
        if (
          recursos.length === 0 ||
          recursos.some(
            (recurso) =>
              !recurso.recursos_modulos_destino.some(
                (destino) => destino.modulos_sistema.activo,
              ),
          )
        ) {
          throw new ReglaOperacionCronogramaException(
            'NO_PROCESABLE',
            `El contenido «${contenido.contenidos.nombre_contenido}» debe tener al menos un recurso y cada recurso debe tener un módulo destino activo antes de activar el cronograma.`,
            'CONTENIDO_SIN_RECURSOS_O_MODULO',
          );
        }
        const inicio = contenido.fecha_inicio_disponibilidad;
        const fin = contenido.fecha_fin_disponibilidad;
        // fecha_fin de la unidad es su último día: el contenido puede durar
        // hasta la medianoche siguiente.
        if (
          !inicio ||
          !fin ||
          !(inicio < fin) ||
          inicio < unidad.fecha_inicio ||
          fin.getTime() > unidad.fecha_fin.getTime() + MS_POR_DIA
        ) {
          throw new ReglaOperacionCronogramaException(
            'SOLICITUD_INVALIDA',
            'Las fechas del contenido deben estar dentro del rango de su unidad temporal.',
            'CONTENIDO_FUERA_DE_UNIDAD',
          );
        }
        if (
          contenido.orden_contenido === null ||
          !Number.isInteger(contenido.orden_contenido)
        ) {
          throw new ReglaOperacionCronogramaException(
            'SOLICITUD_INVALIDA',
            'Cada contenido debe tener un orden definido dentro del cronograma.',
            'ORDEN_CONTENIDO_REQUERIDO',
          );
        }
        if (ordenesContenido.has(contenido.orden_contenido)) {
          throw new ReglaOperacionCronogramaException(
            'CONFLICTO',
            'Existe duplicidad en el orden de contenidos dentro de una unidad temporal.',
            'ORDEN_CONTENIDO_DUPLICADO',
          );
        }
        ordenesContenido.add(contenido.orden_contenido);
        contenidos++;
      }
    }
    // La plantilla se desplaza según el inicio individual, incluso con fechas históricas.
    if (contenidos === 0) throw new CronogramaSinContenidoProgramadoException();
    // Sin días libres: cada unidad empieza el día siguiente al fin de la anterior.
    const ruptura = buscarRupturaContinuidad(
      ordenadas.map((u) => ({
        nombre: u.nombre_unidad,
        fechaInicio: u.fecha_inicio,
        fechaFin: u.fecha_fin,
      })),
    );
    if (ruptura) throw new UnidadesTemporalesNoContinuasException(ruptura);
    // Cada unidad necesita su conversación publicada y dentro de sus días.
    const sinFlujo = ordenadas.filter((u) => !u.flujos.publicado);
    if (sinFlujo.length > 0)
      throw new UnidadesSinFlujoPublicadoException(
        sinFlujo.map((u) => u.nombre_unidad),
      );
    const fueraDeRango = ordenadas.filter(
      (u) =>
        u.flujos.ultimoDiaPublicado > diasDeUnidad(u.fecha_inicio, u.fecha_fin),
    );
    if (fueraDeRango.length > 0)
      throw new NodosFueraDeUnidadException(
        fueraDeRango.map((u) => u.nombre_unidad),
      );
  }
}
