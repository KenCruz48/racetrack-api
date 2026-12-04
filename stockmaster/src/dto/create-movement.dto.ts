import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt, Min, Max } from 'class-validator';
import { MovementType } from '../entities/movimiento.entity';

export class CreateMovementDto {
  // Solo permite movimientos de entrada o salida
  @ApiProperty({ enum: MovementType })
  @IsEnum(MovementType)
  tipo!: MovementType;

  // Exige una cantidad entera, positiva y dentro del límite
  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  cantidad!: number;

  // Exige un ID de producto entero y positivo
  @ApiProperty()
  @IsInt()
  @Min(1)
  productoId!: number;
}
