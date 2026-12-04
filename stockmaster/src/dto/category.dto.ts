import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, Length } from 'class-validator';

export class CategoryDto {
  // Define el campo nombre en la documentación de Swagger
  @ApiProperty()

  // Valida que el nombre sea texto, no esté vacío y tenga máximo 100 caracteres
  @IsString()
  @Matches(/\S/)
  @Length(1, 100)
  nombre!: string;
}
