import { Injectable, ExecutionContext, CanActivate } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../entities/usuario.entity';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(
      'roles',
      [
        context.getHandler(),
        context.getClass(),
      ],
    );

    return (
      !roles ||
      roles.includes(
        context.switchToHttp().getRequest().user?.rol,
      )
    );
  }
}
