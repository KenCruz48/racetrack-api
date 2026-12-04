import { Module } from '@nestjs/common';

import { InventarioModule } from '../inventario/inventario.module';
import { CategoriesController } from './categorias.controller';

@Module({
  // Importa el módulo que proporciona el servicio de inventario
  imports: [
    InventarioModule,
  ],

  // Habilita el controlador que recibe las peticiones de categorías
  controllers: [
    CategoriesController,
  ],
})
export class CategoriasModule {}
