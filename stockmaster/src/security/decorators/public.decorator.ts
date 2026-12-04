import { SetMetadata } from '@nestjs/common';

// Marca una ruta como pública para que JwtAuthGuard no exija un token
export const Public = () => SetMetadata('public', true);
