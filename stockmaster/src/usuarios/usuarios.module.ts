import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersController } from './usuarios.controller';

@Module({
  // Importa AuthModule para poder utilizar AuthService
  imports: [
    AuthModule,
  ],

  // Habilita las rutas de gestión de usuarios
  controllers: [
    UsersController,
  ],
})
export class UsuariosModule {}
