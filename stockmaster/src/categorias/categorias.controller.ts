import {
  Controller,
  Post,
  Get,
  Body,
  Query,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiTags,
} from '@nestjs/swagger';

import { InventoryService } from '../inventario/inventory.service';
import { CategoryDto } from '../dto/category.dto';
import { PageDto } from '../dto/page.dto';
import { Roles } from '../security/decorators/roles.decorator';
import { Role } from '../entities/usuario.entity';

@ApiTags('Categorías')
@ApiBearerAuth()
@Controller('categorias')
export class CategoriesController {
  // Conecta el controlador con el servicio de inventario
  constructor(
    private inventory: InventoryService,
  ) {}

  // Solo ADMIN puede crear categorías
  @Post()
  @Roles(Role.ADMIN)
  create(
    @Body() dto: CategoryDto,
  ) {
    return this.inventory.createCategory(dto.nombre);
  }

  // Consulta las categorías registradas utilizando paginación
  @Get()
  list(
    @Query() page: PageDto,
  ) {
    return this.inventory.categories(page);
  }
}
