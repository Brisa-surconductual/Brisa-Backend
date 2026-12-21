import { randomUUID } from "crypto";


export class UnidadTemporal {
  constructor(
    readonly id_unidad_Temporal: string,
    readonly id_cronograma: string,
    readonly nombre: String,
    readonly orden_unidad: number,
    readonly fecha_inicio: Date,
    readonly fecha_fin: Date,
    readonly utilizada_por_usuario: boolean,
    readonly fecha_creacion: Date,
    readonly fecha_actualizacion: Date,
    readonly tiene_historia: boolean = false,
  ) {}


  static crear(
    id_cronograma: string,
    nombre: String,
    orden_unidad: number,
    fecha_inicio: Date,
    fecha_fin: Date,
    tieneHistoria: boolean = false,
  ): UnidadTemporal {
    return new UnidadTemporal(
      randomUUID(),
      id_cronograma,
      nombre,
      orden_unidad,
      fecha_inicio,
      fecha_fin,
      false,
      new Date(),
      new Date(),
      tieneHistoria,
    );
  }

  static actualizar(
    unidadTemporal: UnidadTemporal,
    nuevoNombre: String,
    nuevaFechaInicio: Date,
    nuevaFechaFin: Date,
    nuevoOrdenUnidad: number,
    tieneHistoria: boolean = unidadTemporal.tiene_historia,
  ): UnidadTemporal {
    return new UnidadTemporal(
      unidadTemporal.id_unidad_Temporal,
      unidadTemporal.id_cronograma,
      nuevoNombre,
      nuevoOrdenUnidad,
      nuevaFechaInicio,
      nuevaFechaFin,
      unidadTemporal.utilizada_por_usuario,
      unidadTemporal.fecha_creacion,
      new Date(),
      tieneHistoria,
    );
  }
  

  obtenerEstado(fechaReferencia: Date = new Date()): 'PROGRAMADO' | 'ACTIVO' | 'FINALIZADO' {
          if (!this.fecha_inicio || !this.fecha_fin) {
              return 'PROGRAMADO';
          }
  
          if (fechaReferencia < this.fecha_inicio) {
              return 'PROGRAMADO';
          } else if (fechaReferencia >= this.fecha_inicio && fechaReferencia < this.fecha_fin) {
              return 'ACTIVO';
          } else {
              return 'FINALIZADO';
          }
      }
  


}


