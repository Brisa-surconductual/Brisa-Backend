import { SetMetadata } from '@nestjs/common';

/** El acceso de diseño se limita a las operaciones explícitamente habilitadas. */
export const DISENO_BRISA = 'permitir_diseno_brisa';
export const PermitirDisenoBrisa = () => SetMetadata(DISENO_BRISA, true);
