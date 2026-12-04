import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, Length, IsNumberString, IsInt, Min } from 'class-validator';

export class CreateProductDto {
  // Valida el nombre y la descripción del producto
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @Length(1, 150)
  nombre!: string;

  @ApiProperty()
  @IsString()
  @Length(0, 5000)
  descripcion!: string;

  // Valida que el precio tenga un formato decimal correcto
  @ApiProperty({
    example: '15000.00',
    description: 'Decimal como texto; máximo 10 enteros y 2 decimales',
  })
  @IsNumberString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  precio!: string;

  // Exige el ID de una categoría como número entero positivo
  @ApiProperty()
  @IsInt()
  @Min(1)
  categoriaId!: number;
}
