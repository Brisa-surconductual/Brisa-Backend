export abstract class TerminosNotificacionPort {
  abstract consultar(): Promise<string[]>;
}
