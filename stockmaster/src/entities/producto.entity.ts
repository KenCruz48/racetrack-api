import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Category } from './categoria.entity';

// Define la tabla productos en MySQL
@Entity('productos')
export class Product {
  // Llave primaria autogenerada
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 150 })
  nombre!: string;

  @Column({ type: 'text' })
  descripcion!: string;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
  })
  precio!: string;

  // El producto inicia con stock en cero
  @Column({
    type: 'int',
    unsigned: true,
    default: 0,
  })
  stock!: number;

  // Llave foránea que conecta productos con categorías
  @Column()
  categoriaId!: number;

  @ManyToOne(() => Category, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'categoriaId' })
  categoria!: Category;

  // Permite identificar productos activos o eliminados lógicamente
  @Column({ default: true })
  activo!: boolean;
}
