import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { User, Role } from '../entities/usuario.entity';
import { Category } from '../entities/categoria.entity';
import { Product } from '../entities/producto.entity';
import { Movement, MovementType } from '../entities/movimiento.entity';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { CreateMovementDto } from '../dto/create-movement.dto';
import { PageDto } from '../dto/page.dto';
import { handleUnique } from '../auth/auth.service';

// Calcula el nuevo stock y evita cantidades inválidas o existencias negativas
export function nextStock(
  stock: number,
  tipo: MovementType,
  cantidad: number,
): number {
  if (
    !Number.isInteger(cantidad) ||
    cantidad <= 0 ||
    cantidad > 2147483647
  ) {
    throw new BadRequestException('Cantidad inválida');
  }

  if (!Object.values(MovementType).includes(tipo)) {
    throw new BadRequestException('Tipo inválido');
  }

  const result =
    stock + (tipo === MovementType.ENTRADA ? cantidad : -cantidad);

  if (result < 0) {
    throw new ConflictException('Stock insuficiente');
  }

  if (result > 2147483647) {
    throw new ConflictException('Límite de stock excedido');
  }

  return result;
}

@Injectable()
export class InventoryService {
  constructor(private db: DataSource) {}

  // Registra categorías y permite consultarlas por páginas
  async createCategory(nombre: string) {
    try {
      return await this.db.getRepository(Category).save({ nombre });
    } catch (error) {
      handleUnique(error);
    }
  }

  categories(p: PageDto) {
    return this.db.getRepository(Category).find({
      order: { id: 'ASC' },
      skip: (p.page - 1) * p.limit,
      take: p.limit,
    });
  }

  async category(id: number) {
    if (
      !(await this.db.getRepository(Category).existsBy({ id }))
    ) {
      throw new NotFoundException('Categoría no encontrada');
    }
  }

  // Crea productos con stock inicial cero y estado activo
  async createProduct(dto: CreateProductDto) {
    await this.category(dto.categoriaId);

    return this.db.getRepository(Product).save({
      ...dto,
      stock: 0,
      activo: true,
    });
  }

  products(p: PageDto) {
    return this.db.getRepository(Product).find({
      where: { activo: true },
      relations: { categoria: true },
      order: { id: 'ASC' },
      skip: (p.page - 1) * p.limit,
      take: p.limit,
    });
  }

  async product(id: number) {
    const product = await this.db.getRepository(Product).findOne({
      where: { id, activo: true },
      relations: { categoria: true },
    });

    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }

    return product;
  }

  // Actualiza productos dentro de una transacción con bloqueo de escritura
  async updateProduct(id: number, dto: UpdateProductDto) {
    if (dto.categoriaId !== undefined) {
      await this.category(dto.categoriaId);
    }

    return this.db.transaction(async manager => {
      const product = await manager.findOne(Product, {
        where: { id, activo: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (!product) {
        throw new NotFoundException('Producto no encontrado');
      }

      Object.assign(
        product,
        Object.fromEntries(
          Object.entries(dto).filter(([, v]) => v !== undefined),
        ),
      );

      return manager.save(product);
    });
  }

  // Desactiva el producto solamente cuando su stock es cero
  async deleteProduct(id: number) {
    await this.db.transaction(async manager => {
      const product = await manager.findOne(Product, {
        where: { id, activo: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (!product) {
        throw new NotFoundException('Producto no encontrado');
      }

      if (product.stock !== 0) {
        throw new ConflictException(
          'El producto debe tener stock cero para eliminarse',
        );
      }

      product.activo = false;

      await manager.save(product);
    });
  }

  // Registra entradas y salidas actualizando el stock en una sola transacción
  async movement(dto: CreateMovementDto, usuarioId: number) {
    return this.db.transaction(async manager => {
      const product = await manager.findOne(Product, {
        where: {
          id: dto.productoId,
          activo: true,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!product) {
        throw new NotFoundException('Producto no encontrado');
      }

      product.stock = nextStock(
        product.stock,
        dto.tipo,
        dto.cantidad,
      );

      await manager.save(product);

      const movement = await manager.save(
        Movement,
        manager.create(Movement, {
          ...dto,
          usuarioId,
        }),
      );

      return {
        ...movement,
        stockActual: product.stock,
      };
    });
  }

  // Consulta el historial de movimientos con sus productos y responsables
  async movements(p: PageDto, productoId?: number) {
    if (
      productoId !== undefined &&
      !(await this.db.getRepository(Product).existsBy({
        id: productoId,
      }))
    ) {
      throw new NotFoundException('Producto no encontrado');
    }

    return this.db.getRepository(Movement).find({
      where: productoId === undefined ? {} : { productoId },
      relations: {
        producto: true,
        usuario: true,
      },
      order: { id: 'DESC' },
      skip: (p.page - 1) * p.limit,
      take: p.limit,
    });
  }
}
