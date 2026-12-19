import { Injectable } from '@nestjs/common';
import { Usuario } from '../../domain/entities/usuarios.entity';
import { EstadoRegistro } from '../../domain/enums/estado-registro.enum';
import { Rol } from '../../domain/enums/rol.enum';
import { ConsentimientosRepository } from '../../domain/repositories/consetimientos.repository';

@Injectable()
export class EstadoRegistroSesionService {
  constructor(private readonly consentimientos: ConsentimientosRepository) {}

  async resolver(
    usuario: Usuario,
    obtenerVigente = () => this.consentimientos.obtenerIdConsitimientoVigente(),
  ): Promise<EstadoRegistro> {
    if (
      usuario.rol !== Rol.ESTUDIANTE ||
      usuario.estadoRegistro === EstadoRegistro.PENDIENTE_CONSENTIMIENTO
    ) {
      return usuario.estadoRegistro;
    }

    if (
      !usuario.consentimeintoAceptado ||
      !usuario.registroConsumoAceptado ||
      !usuario.idConsentimiento ||
      usuario.idConsentimiento !== (await obtenerVigente())
    ) {
      return EstadoRegistro.PENDIENTE_CONSENTIMIENTO;
    }
    return usuario.estadoRegistro;
  }
}
