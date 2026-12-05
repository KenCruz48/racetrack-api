import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class RegisterDto {
  // Valida que el nombre sea texto de 1 a 100 caracteres
  @ApiProperty()
  @IsString()
  @Length(1, 100)
  nombre!: string;

  // Normaliza el correo y verifica su formato
  @ApiProperty()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim().toLowerCase()
      : value
  )
  @IsEmail()
  @Length(3, 254)
  email!: string;

  // Exige una contraseña de 12 a 72 caracteres ASCII
  @ApiProperty({
    minLength: 12,
    maxLength: 72,
  })
  @IsString()
  @Length(12, 72)
  @Matches(/^[\x20-\x7E]+$/, {
    message: 'Use entre 12 y 72 caracteres ASCII para la contraseña',
  })
  password!: string;
}
