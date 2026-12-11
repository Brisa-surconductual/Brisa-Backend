import { Injectable } from '@nestjs/common';
import type { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import type { AlcancePermiso } from '../../../domain/enums/alcance-permiso.enum';
import type { ModalidadAccesoIndividual } from '../../../domain/enums/modalidad-acceso-individual.enum';
import { decidirAccesoIndividual } from '../../../domain/policies/acceso-individual.policy';
import { ConfiguracionAccesoIndividualRepository } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import { PermisosIndividualesRepository } from '../../../domain/repositories/permisos-individuales.repository';
import { BitacoraRepository } from '../../ports/auditoria.port';

/** Origen del participante consultado, según lo que traiga la ruta protegida. */
export type ParticipanteConsultado = { codigo: string } | { idSesion: string };

export interface AccesoIndividualVerificado {
  permitido: boolean;
  /** Modalidad con la que se decidió; se deja en la bitácora de la consulta. */
  modalidad: ModalidadAccesoIndividual;
}

/**
 * RF-04 / RF-145: ¿el usuario puede consultar a ese participante? El permiso
 * individual solo se consulta cuando la modalidad lo exige. Lo usa el guard
 * `@RequierePermisoIndividual`.
 */
@Injectable()
export class VerificarAccesoIndividualUseCase {
  constructor(
    private readonly configuracion: ConfiguracionAccesoIndividualRepository,
    private readonly permisos: PermisosIndividualesRepository,
    private readonly transacciones: BitacoraRepository,
  ) {}

  execute(
    idUsuario: string,
    rol: Rol,
    participante: ParticipanteConsultado | null,
    alcance: AlcancePermiso,
  ): Promise<AccesoIndividualVerificado> {
    return this.transacciones.enTransaccion(async (tx) => {
      const { modalidad } = await this.configuracion.obtener(tx, false);
      const decision = decidirAccesoIndividual(rol, modalidad);
      const permitido =
        decision === 'PERMITIDO' ||
        (decision === 'REQUIERE_PERMISO' &&
          participante !== null &&
          (await this.permisos.tieneVigente(
            tx,
            idUsuario,
            participante,
            alcance,
          )));
      return { permitido, modalidad };
    });
  }
}
