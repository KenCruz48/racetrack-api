import {
  Injectable,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryFailedError } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { User, Role } from '../entities/usuario.entity';
import { RegisterDto } from '../dto/register.dto';
import { LoginDto } from '../dto/login.dto';

// Detecta registros duplicados en MySQL
export function handleUnique(error: unknown): never {
  if (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
  ) {
    throw new ConflictException('El registro ya existe');
  }

  throw error;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private users: Repository<User>,
    private jwt: JwtService,
  ) {}

  // Registra usuarios con contraseña protegida y rol CONSULTOR
  async register(dto: RegisterDto) {
    const user = this.users.create({
      ...dto,
      password: await bcrypt.hash(dto.password, 12),
      rol: Role.CONSULTOR,
    });

    try {
      await this.users.save(user);
    } catch (error) {
      handleUnique(error);
    }

    return {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
    };
  }

  // Busca el usuario y verifica su contraseña con bcrypt
  async login(dto: LoginDto) {
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.password')
      .where('u.email = :email', {
        email: dto.email,
      })
      .getOne();

    if (
      !user ||
      !(await bcrypt.compare(dto.password, user.password))
    ) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // Genera el token JWT para el usuario autenticado
    return {
      access_token: await this.jwt.signAsync({
        sub: user.id,
      }),
      token_type: 'Bearer',
      expires_in: 3600,
    };
  }

  // Cambia el rol de un usuario existente
  async setRole(id: number, rol: Role) {
    const user = await this.users.findOneBy({
      id,
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    user.rol = rol;

    return this.users.save(user);
  }
}
