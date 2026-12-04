import { IsEmail, IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class LoginDto {
  // Normaliza el correo y verifica que tenga un formato válido
  @ApiProperty()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim().toLowerCase()
      : value
  )
  @IsEmail()
  email!: string;

  // Valida que la contraseña sea texto de 1 a 72 caracteres
  @ApiProperty()
  @IsString()
  @Length(1, 72)
  password!: string;
}
