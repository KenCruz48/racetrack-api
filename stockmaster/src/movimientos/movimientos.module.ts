import { Module } from '@nestjs/common';
import { InventarioModule } from '../inventario/inventario.module';
import { MovementsController } from './movimientos.controller';

@Module({
  // Importa el módulo que proporciona el servicio de inventario
  imports: [
    InventarioModule,
  ],

  // Habilita las rutas HTTP para registrar y consultar movimientos
  controllers: [
    MovementsController,
  ],
})
export class MovimientosModule {}
