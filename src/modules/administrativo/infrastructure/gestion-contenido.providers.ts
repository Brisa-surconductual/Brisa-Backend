import type { Provider } from '@nestjs/common';
import { GestionContenidoException } from '../application/exceptions/gestion-contenido.exception';
import { ContenidoNarrativoPort } from '../application/ports/contenido-narrativo.port';
import { MensajesNotificacionPort } from '../application/ports/mensajes-notificacion.port';
import { M07MensajesNotificacionAdapter } from './notificaciones/m07-mensajes-notificacion.adapter';

const narrativaNoDisponible = () =>
  Promise.reject(
    new GestionContenidoException('MODULO_NARRATIVO_NO_DISPONIBLE'),
  );

/** La narrativa sigue provisional hasta que M-6 exporte sus casos de uso. */
export const GestionContenidoInfrastructureProviders: Provider[] = [
  // M07: el banco de mensajes (RF-84 a RF-86).
  {
    provide: MensajesNotificacionPort,
    useClass: M07MensajesNotificacionAdapter,
  },
  {
    provide: ContenidoNarrativoPort,
    useValue: {
      listarCapitulos: narrativaNoDisponible,
      crearCapitulo: narrativaNoDisponible,
      editarCapitulo: narrativaNoDisponible,
      publicarCapitulo: narrativaNoDisponible,
      inactivarCapitulo: narrativaNoDisponible,
      listarLogros: narrativaNoDisponible,
      crearLogro: narrativaNoDisponible,
      editarLogro: narrativaNoDisponible,
      activarLogro: narrativaNoDisponible,
      inactivarLogro: narrativaNoDisponible,
      guardarReglaNivel: narrativaNoDisponible,
      consultarCobertura: narrativaNoDisponible,
    } satisfies ContenidoNarrativoPort,
  },
];
