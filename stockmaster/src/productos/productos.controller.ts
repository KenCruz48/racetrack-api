import { Controller, Post, Get, Patch, Delete, Body, Param, Query, ParseIntPipe, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryService } from '../inventario/inventory.service';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { PageDto } from '../dto/page.dto';
import { Roles } from '../security/decorators/roles.decorator';
import { Role } from '../entities/usuario.entity';

@ApiTags('Productos')
@ApiBearerAuth()
@Controller('productos')
export class ProductsController {
  constructor(
    private inventory: InventoryService,
  ) {}

  // Permite a ADMIN y BODEGUERO crear productos
  @Post()
  @Roles(Role.ADMIN, Role.BODEGUERO)
  create(
    @Body() dto: CreateProductDto,
  ) {
    return this.inventory.createProduct(dto);
  }

  // Consulta los productos utilizando paginación
  @Get()
  list(
    @Query() page: PageDto,
  ) {
    return this.inventory.products(page);
  }

  @Get(':id')
  get(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventory.product(id);
  }

  // Consulta el historial de movimientos de un producto
  @Get(':id/movimientos')
  movements(
    @Param('id', ParseIntPipe) id: number,
    @Query() page: PageDto,
  ) {
    return this.inventory.movements(page, id);
  }

  // Solo ADMIN puede modificar los datos de un producto
  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return this.inventory.updateProduct(id, dto);
  }

  // Solo ADMIN puede eliminar productos
  @Delete(':id')
  @HttpCode(204)
  @Roles(Role.ADMIN)
  delete(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventory.deleteProduct(id);
  }
}
