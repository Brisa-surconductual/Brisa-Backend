export interface LogroUsuarioProps {
  readonly idUsuario: string;
  readonly idLogro: string;
  readonly idVersionLogro: string;
  readonly fechaDesbloqueo: Date;
}

/** RF-110: logro desbloqueado, una sola vez por usuario. */
export class LogroUsuario {
  constructor(readonly datos: LogroUsuarioProps) {}
}
