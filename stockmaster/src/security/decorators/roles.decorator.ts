import { SetMetadata } from '@nestjs/common';
import { Role } from '../../entities/usuario.entity';

// Importa los roles definidos en la entidad de usuarios
// Guarda los roles autorizados para que RolesGuard pueda verificarlos
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
