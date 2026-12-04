import { PartialType } from '@nestjs/swagger';
import { CreateProductDto } from './create-product.dto';

// Reutiliza las validaciones de creación y permite actualizaciones parciales
export class UpdateProductDto extends PartialType(CreateProductDto, {
  // No permite omitir la validación de valores null
  skipNullProperties: false,
}) {}
