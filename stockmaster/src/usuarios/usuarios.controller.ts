import { Controller, Patch, Body, Param, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { RoleDto } from '../dto/role.dto';
import { Roles } from '../security/decorators/roles.decorator';
import { Role } from '../entities/usuario.entity';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Controller('usuarios')
export class UsersController {
  // Conecta el controlador con el servicio de autenticación
  constructor(
    private auth: AuthService,
  ) {}

  // Define la ruta para cambiar roles, exclusiva de ADMIN
  @Patch(':id/rol')
  @Roles(Role.ADMIN)
  role(
    // Recibe el ID del usuario y el nuevo rol
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RoleDto,
  ) {
    return this.auth.setRole(id, dto.rol);
  }
}
