import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';
import { MotivoPausaNoDisponible } from '../../domain/enums/motivo-pausa-no-disponible.enum';

export type CodigoErrorPausaAdministrativa =
  | 'PARTICIPANTE_NO_ENCONTRADO'
  | 'SIN_CRONOGRAMA_ASIGNADO'
  | 'CRONOGRAMA_NO_ACTIVO'
  | 'CRONOGRAMA_SIN_UNIDADES'
  | 'FECHA_INICIO_FUERA_RANGO'
  | 'PAUSA_SOLAPADA'
  | 'FECHAS_PAUSA_INVALIDAS'
  | 'ERROR_REGISTRO_PAUSA'
  | 'ERROR_CONSULTA_CRONOGRAMA_ASIGNADO';

const formatoFecha = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Fecha en `dd/MM/yyyy`, en la zona horaria de Colombia. */
function formatearFecha(fecha: Date): string {
  const partes = Object.fromEntries(
    formatoFecha.formatToParts(fecha).map((parte) => [parte.type, parte.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year}`;
}

/**
 * Texto del motivo por el que no se puede registrar una pausa. Lo comparten
 * el error del POST y el campo `mensaje_no_disponible` del GET, para que el
 * administrativo lea lo mismo en ambos.
 */
export function mensajeCronogramaNoDisponible(
  motivo: MotivoPausaNoDisponible,
  cronograma: { nombreCronograma: string; estadoCronograma: string } | null,
): string {
  switch (motivo) {
    case MotivoPausaNoDisponible.CRONOGRAMA_NO_ACTIVO:
      return `El cronograma «${cronograma?.nombreCronograma}» del participante está ${cronograma?.estadoCronograma}; solo se pueden registrar pausas sobre un cronograma ACTIVO.`;
    case MotivoPausaNoDisponible.CRONOGRAMA_SIN_UNIDADES:
      return `El cronograma «${cronograma?.nombreCronograma}» del participante no tiene unidades temporales, por lo que no tiene un rango de fechas.`;
    default:
      return 'El participante no tiene un cronograma asignado.';
  }
}

/**
 * Errores del registro de pausas administrativas y de la consulta del
 * cronograma asignado (RF-22B), con sobre `{ status, codigo, mensaje }`.
 */
export class PausaAdministrativaException extends ExcepcionDominio {
  private constructor(
    readonly codigo: CodigoErrorPausaAdministrativa,
    readonly tipo: TipoErrorDominio,
    mensaje: string,
    cause?: unknown,
  ) {
    super(mensaje, codigo, undefined, { cause });
  }

  static participanteNoEncontrado(): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'PARTICIPANTE_NO_ENCONTRADO',
      'NO_ENCONTRADO',
      'El participante seleccionado no existe o no es un estudiante.',
    );
  }

  static sinCronogramaAsignado(): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'SIN_CRONOGRAMA_ASIGNADO',
      'NO_PROCESABLE',
      mensajeCronogramaNoDisponible(
        MotivoPausaNoDisponible.SIN_CRONOGRAMA_ASIGNADO,
        null,
      ),
    );
  }

  static cronogramaNoActivo(
    nombreCronograma: string,
    estado: string,
  ): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'CRONOGRAMA_NO_ACTIVO',
      'NO_PROCESABLE',
      mensajeCronogramaNoDisponible(
        MotivoPausaNoDisponible.CRONOGRAMA_NO_ACTIVO,
        { nombreCronograma, estadoCronograma: estado },
      ),
    );
  }

  static cronogramaSinUnidades(
    nombreCronograma: string,
  ): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'CRONOGRAMA_SIN_UNIDADES',
      'NO_PROCESABLE',
      mensajeCronogramaNoDisponible(
        MotivoPausaNoDisponible.CRONOGRAMA_SIN_UNIDADES,
        { nombreCronograma, estadoCronograma: '' },
      ),
    );
  }

  static fechaInicioFueraRango(
    nombreCronograma: string,
    inicio: Date,
    fin: Date,
  ): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'FECHA_INICIO_FUERA_RANGO',
      'NO_PROCESABLE',
      `La fecha de inicio de la pausa debe estar entre el ${formatearFecha(inicio)} y el ${formatearFecha(fin)}, rango del cronograma «${nombreCronograma}» del participante.`,
    );
  }

  /** Sin intervalo cuando el choque lo detecta la restricción de la BD. */
  static pausaSolapada(intervalo?: {
    fechaInicio: Date;
    fechaFin: Date;
  }): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'PAUSA_SOLAPADA',
      'CONFLICTO',
      intervalo
        ? `La pausa se solapa con la pausa registrada del ${formatearFecha(intervalo.fechaInicio)} al ${formatearFecha(intervalo.fechaFin)}.`
        : 'La pausa se solapa con una pausa previamente registrada para este participante.',
    );
  }

  static fechasPausaInvalidas(): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'FECHAS_PAUSA_INVALIDAS',
      'SOLICITUD_INVALIDA',
      'La fecha de finalización de la pausa no puede ser anterior a la fecha de inicio.',
    );
  }

  static errorRegistro(cause?: unknown): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'ERROR_REGISTRO_PAUSA',
      'FALLO_INTERNO',
      'No fue posible registrar la pausa administrativa en este momento. Intente nuevamente más tarde.',
      cause,
    );
  }

  static errorConsultaCronogramaAsignado(
    cause?: unknown,
  ): PausaAdministrativaException {
    return new PausaAdministrativaException(
      'ERROR_CONSULTA_CRONOGRAMA_ASIGNADO',
      'FALLO_INTERNO',
      'No fue posible consultar el cronograma del participante en este momento. Intente nuevamente más tarde.',
      cause,
    );
  }
}
