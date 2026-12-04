import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './config/database.config';
import { JwtAuthGuard } from './security/guards/jwt-auth.guard';
import { RolesGuard } from './security/guards/roles.guard';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { CategoriasModule } from './categorias/categorias.module';
import { ProductosModule } from './productos/productos.module';
import { MovimientosModule } from './movimientos/movimientos.module';
import { InventarioModule } from './inventario/inventario.module';

@Module({
  imports: [
    // Carga las variables de entorno y valida la clave JWT
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env) => {
        if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
          throw new Error(
            'JWT_SECRET debe tener al menos 32 caracteres',
          );
        }

        return env;
      },
    }),

    // Configura la conexión con MySQL mediante TypeORM
    TypeOrmModule.forRootAsync({
      useFactory: databaseOptions,
    }),

    // Registra los módulos que forman StockMaster
    InventarioModule,
    AuthModule,
    UsuariosModule,
    CategoriasModule,
    ProductosModule,
    MovimientosModule,
  ],

  // Activa la autenticación JWT para las rutas protegidas
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },

    // Verifica los permisos según el rol del usuario
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
