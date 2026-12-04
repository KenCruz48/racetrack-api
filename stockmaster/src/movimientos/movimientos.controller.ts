import { Controller, Post, Get, Body, Req, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryService } from '../inventario/inventory.service';
import { CreateMovementDto } from '../dto/create-movement.dto';
import { PageDto } from '../dto/page.dto';
import { Roles } from '../security/decorators/roles.decorator';
import { Role, User } from '../entities/usuario.entity';

@ApiTags('Movimientos')
@ApiBearerAuth()
@Controller('movimientos')
export class MovementsController {
  constructor(
    private inventory: InventoryService,
  ) {}

  // Solo BODEGUERO puede registrar entradas y salidas
  @Post()
  @Roles(Role.BODEGUERO)
  create(
    @Body() dto: CreateMovementDto,
    @Req() req: { user: User },
  ) {
    // Envía los datos del movimiento y el ID del usuario autenticado
    return this.inventory.movement(dto, req.user.id);
  }

  // Consulta el historial de movimientos utilizando paginación
  @Get()
  list(
    @Query() page: PageDto,
  ) {
    return this.inventory.movements(page);
  }
}
