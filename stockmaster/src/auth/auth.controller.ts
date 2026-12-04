import { Controller, Post, Get, Body, Req, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from '../dto/register.dto';
import { LoginDto } from '../dto/login.dto';
import { Public } from '../security/decorators/public.decorator';
import { User } from '../entities/usuario.entity';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
  ) {}

  // Recibe los datos y solicita registrar un usuario
  @Public()
  @Post('register')
  register(
    @Body() dto: RegisterDto,
  ) {
    return this.auth.register(dto);
  }

  // Recibe las credenciales y solicita generar el JWT
  @Public()
  @Post('login')
  @HttpCode(200)
  login(
    @Body() dto: LoginDto,
  ) {
    return this.auth.login(dto);
  }

  // Devuelve los datos del usuario autenticado
  @ApiBearerAuth()
  @Get('me')
  me(
    @Req() req: { user: User },
  ) {
    return req.user;
  }
}
