export const EVENTO_VARIABLE_REGISTRADA = 'chat.variable-registrada';
export const TIPO_EVENTO_VARIABLE_REGISTRADA = 'CHAT_VARIABLE_REGISTRADA';

/** RF-53: la sesión tiene respuestas nuevas que son dato; puede seguir abierta. */
export interface EventoVariableRegistrada {
  id_evento: string;
  tipo: typeof TIPO_EVENTO_VARIABLE_REGISTRADA;
  version: '1.0';
  id_usuario: string;
  id_sesion: string;
  timestamp: string;
}
