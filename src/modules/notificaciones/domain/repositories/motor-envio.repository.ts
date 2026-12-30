import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type { NuevaNotificacionHistorial } from '../entities/notificacion-historial.entity';
import type { TipoMensaje } from '../mensajes.types';
import type {
  EstadoDestinatarioMotor,
  EnvioMotor,
  ResumenCupoMotor,
  SolicitudMotorPersistida,
} from '../motor-envio.types';

/** La solicitud que se acaba de registrar no quedó guardada como promete el puerto. */
export class SolicitudMotorNoPersistidaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO';

  constructor(cause: unknown) {
    super(
      'No fue posible confirmar el registro de la solicitud de notificación.',
      'SOLICITUD_MOTOR_NO_PERSISTIDA',
      cause,
    );
  }
}

export abstract class MotorEnvioRepository {
  abstract estadoDestinatario(
    idUsuario: string,
  ): Promise<EstadoDestinatarioMotor | null>;
  abstract vigenciaHoras(tipo: TipoMensaje): Promise<number | null>;
  /** Registra la solicitud y su historial en una misma transacción. */
  abstract registrar(
    nueva: NuevaNotificacionHistorial,
    ocurridoEn: Date,
    expiraEn: Date,
    prioridad: number,
    programado?: boolean,
  ): Promise<string | null>;
  abstract usuariosListos(limite: number): Promise<string[]>;
  abstract reclamarUsuario(idUsuario: string, token: string): Promise<boolean>;
  abstract liberarUsuario(idUsuario: string, token: string): Promise<void>;
  abstract vigenteReclamo(idUsuario: string, token: string): Promise<boolean>;
  abstract cancelarPorGraduacion(idUsuario: string): Promise<void>;
  abstract siguiente(
    idUsuario: string,
  ): Promise<SolicitudMotorPersistida | null>;
  abstract resumenCupo(
    idUsuario: string,
    desde: Date,
    hasta: Date,
    excluir: string,
    limite: number,
  ): Promise<ResumenCupoMotor>;
  abstract seleccionar(
    idNotificacion: string,
    idMensaje: string,
    texto: string,
  ): Promise<boolean>;
  abstract reservar(
    idNotificacion: string,
    idUsuario: string,
    token: string,
  ): Promise<boolean>;
  abstract aplazar(
    idNotificacion: string,
    hasta: Date,
    causa: string | null,
  ): Promise<void>;
  abstract envio(idNotificacion: string): Promise<EnvioMotor | null>;
  abstract reclamarEnvio(idNotificacion: string): Promise<EnvioMotor | null>;
  abstract terminarEnvio(
    idNotificacion: string,
    estado: 'CANCELADA' | 'EXPIRADA',
    causa: string,
  ): Promise<void>;
}
