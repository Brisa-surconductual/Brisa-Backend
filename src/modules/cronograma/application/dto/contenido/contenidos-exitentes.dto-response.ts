import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { TipoContenido } from '../../../domain/enums/tipo-contenido.enum';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { EstadoCatalogoContenido } from '../../../domain/repositories/catalogo-contenido.repository';

export class ContenidosExitentesDtoResponse {
  @IsString()
  idContenido!: string;

  /** Programación más antigua del contenido; null si no está programado. */
  @IsString()
  @IsOptional()
  idAsociasionUnidadTemporalContenido!: string | null;

  /** true si está programado en cualquier cronograma (no solo en uno concreto). */
  @IsBoolean()
  asociado!: boolean;

  @IsString()
  nombre!: string;

  @IsEnum(TipoContenido)
  tipoContenido!: TipoContenido;

  @IsDate()
  fechaCreacionContenido!: Date;

  @IsString()
  @IsOptional()
  nombreUnidadTemporal?: string | null;

  @IsString()
  @IsOptional()
  nombreUnidadPadreCronograma!: string | null;

  @IsEnum(EstadoCronograma)
  @IsOptional()
  estadoCronograma?: EstadoCronograma | null;

  /** Al menos un recurso y cada recurso con un módulo destino activo. */
  @IsBoolean()
  listoParaProgramar!: boolean;

  @IsInt()
  @Min(0)
  cantidadRecursos!: number;

  /** Cronogramas donde ya está programado: un contenido va una vez por cronograma. */
  @IsArray()
  @IsString({ each: true })
  idsCronogramasAsociados!: string[];

  static fromCatalogo(
    entrada: EstadoCatalogoContenido,
  ): ContenidosExitentesDtoResponse {
    const dto = new ContenidosExitentesDtoResponse();

    dto.idContenido = entrada.contenido.id_contenido;
    dto.idAsociasionUnidadTemporalContenido = entrada.idAsociacion;
    dto.asociado = entrada.idAsociacion !== null;
    dto.nombre = entrada.contenido.nombre_contenido;
    dto.tipoContenido = entrada.contenido.tipo_contenido;
    dto.fechaCreacionContenido = entrada.contenido.fecha_creacion;
    dto.nombreUnidadTemporal = entrada.nombreUnidadTemporal;
    dto.nombreUnidadPadreCronograma = entrada.nombreCronograma;
    dto.estadoCronograma =
      (entrada.estadoCronograma as EstadoCronograma | null) ?? null;
    dto.listoParaProgramar = entrada.recursosListos;
    dto.cantidadRecursos = entrada.cantidadRecursos;
    dto.idsCronogramasAsociados = entrada.idsCronogramasAsociados;

    return dto;
  }
}
