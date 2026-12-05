import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

// Define los tres roles permitidos en el sistema
export enum Role {
  ADMIN = 'ADMIN',
  BODEGUERO = 'BODEGUERO',
  CONSULTOR = 'CONSULTOR',
}

// Define la tabla usuarios en MySQL
@Entity('usuarios')
export class User {
  // Llave primaria autogenerada
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 100 })
  nombre!: string;

  // El correo debe ser único para cada usuario
  @Column({
    unique: true,
    length: 254,
  })
  email!: string;

  // La contraseña no se devuelve en las consultas normales
  @Column({
    select: false,
    length: 100,
  })
  password!: string;

  @Column({
    type: 'enum',
    enum: Role,
    default: Role.CONSULTOR,
  })
  rol!: Role;
}
