import { Module } from '@nestjs/common';
import { InventarioModule } from '../inventario/inventario.module';
import { ProductsController } from './productos.controller';

@Module({
  // Importa el módulo que proporciona los servicios de inventario
  imports: [
    InventarioModule,
  ],

  // Habilita el controlador que recibe las peticiones de productos
  controllers: [
    ProductsController,
  ],
})
export class ProductosModule {}
