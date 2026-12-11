import { Injectable } from '@nestjs/common';
import { esEndpointPushPermitido } from '../../domain/policies/endpoint-push.policy';
import { NotificacionesError } from '../../domain/push.types';
import { SuscripcionesPushRepository } from '../../domain/repositories/suscripciones-push.repository';

export interface RegistrarSuscripcionEntrada {
  idUsuario: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Endpoint que la renovación reemplaza (pushsubscriptionchange). */
  endpointAnterior?: string;
  agenteUsuario?: string | null;
}

function validarEndpoint(endpoint: string): void {
  if (!esEndpointPushPermitido(endpoint)) {
    throw new NotificacionesError(
      'NOTIFICACIONES_SUSCRIPCION_INVALIDA',
      'La suscripción push no es válida.',
    );
  }
}

/** Registra o renueva la suscripción del dispositivo del usuario. */
@Injectable()
export class RegistrarSuscripcionPushUseCase {
  constructor(private readonly suscripciones: SuscripcionesPushRepository) {}

  async execute(entrada: RegistrarSuscripcionEntrada): Promise<void> {
    validarEndpoint(entrada.endpoint);
    await this.suscripciones.guardar({
      idUsuario: entrada.idUsuario,
      endpoint: entrada.endpoint,
      p256dh: entrada.p256dh,
      auth: entrada.auth,
      agenteUsuario: entrada.agenteUsuario?.slice(0, 255) ?? null,
    });
    if (
      entrada.endpointAnterior &&
      entrada.endpointAnterior !== entrada.endpoint
    ) {
      await this.suscripciones.eliminarDeUsuario(
        entrada.idUsuario,
        entrada.endpointAnterior,
      );
    }
  }
}

/** Baja de una suscripción: permiso revocado o cierre de sesión. */
@Injectable()
export class EliminarSuscripcionPushUseCase {
  constructor(private readonly suscripciones: SuscripcionesPushRepository) {}

  async execute(idUsuario: string, endpoint: string): Promise<void> {
    await this.suscripciones.eliminarDeUsuario(idUsuario, endpoint);
  }
}

/** ¿Este dispositivo sigue suscrito? Se consulta al abrir la app. */
@Injectable()
export class VerificarSuscripcionPushUseCase {
  constructor(private readonly suscripciones: SuscripcionesPushRepository) {}

  async execute(idUsuario: string, endpoint: string): Promise<boolean> {
    return await this.suscripciones.verificar(idUsuario, endpoint);
  }
}
