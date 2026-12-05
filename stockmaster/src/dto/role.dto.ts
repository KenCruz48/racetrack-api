import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { Role } from '../entities/usuario.entity';

export class RoleDto {
  // Muestra los roles disponibles en Swagger
  @ApiProperty({ enum: Role })

  // Solo permite ADMIN, BODEGUERO o CONSULTOR
  @IsEnum(Role)
  rol!: Role;
}
