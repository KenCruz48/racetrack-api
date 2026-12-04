import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

// Define la tabla categorias en MySQL
@Entity('categorias')
export class Category {
  // Llave primaria autogenerada
  @PrimaryGeneratedColumn()
  id!: number;

  // El nombre de la categoría debe ser único
  @Column({
    unique: true,
    length: 100,
  })
  nombre!: string;
}
