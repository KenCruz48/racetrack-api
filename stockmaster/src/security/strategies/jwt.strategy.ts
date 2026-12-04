import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { User } from '../../entities/usuario.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User)
    private users: Repository<User>,
  ) {
    // Extrae y verifica el token JWT enviado en el encabezado Bearer
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
    });
  }

  // Obtiene el ID del usuario almacenado en el token
  async validate(payload: { sub: number }) {
    if (!Number.isInteger(payload.sub)) {
      throw new UnauthorizedException();
    }

    // Consulta MySQL para verificar que el usuario todavía exista
    const user = await this.users.findOneBy({
      id: payload.sub,
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    // Devuelve el usuario para que esté disponible en req.user
    return user;
  }
}
