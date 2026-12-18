export class SolicitarRecuperacionDtoResponse {
  mensaje!: string;

  static crear(): SolicitarRecuperacionDtoResponse {
    const dto = new SolicitarRecuperacionDtoResponse();
    dto.mensaje = 'Recibirás un código de recuperación al correo';
    return dto;
  }
}
