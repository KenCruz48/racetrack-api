import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, Index } from 'typeorm';
import { User } from './usuario.entity';
import { Product } from './producto.entity';

// Define los tipos de movimientos permitidos
export enum MovementType {
  ENTRADA = 'entrada',
  SALIDA = 'salida',
}

// Define la tabla movimientos y un índice para sus consultas
@Entity('movimientos')
@Index(['productoId', 'fecha'])
export class Movement {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({
    type: 'enum',
    enum: MovementType,
  })
  tipo!: MovementType;

  @Column({
    type: 'int',
    unsigned: true,
  })
  cantidad!: number;

  // Guarda automáticamente la fecha del movimiento
  @CreateDateColumn({
    type: 'datetime',
    precision: 6,
  })
  fecha!: Date;

  // Llave foránea que conecta el movimiento con el producto
  @Column()
  productoId!: number;

  @ManyToOne(() => Product, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'productoId' })
  producto!: Product;

  // Llave foránea que identifica al usuario responsable
  @Column()
  usuarioId!: number;

  @ManyToOne(() => User, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'usuarioId' })
  usuario!: User;
}
