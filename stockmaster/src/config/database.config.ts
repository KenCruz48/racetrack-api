import 'dotenv/config';

import { DataSourceOptions } from 'typeorm';

import { User } from '../entities/usuario.entity';
import { Category } from '../entities/categoria.entity';
import { Product } from '../entities/producto.entity';
import { Movement } from '../entities/movimiento.entity';

export function databaseOptions(): DataSourceOptions {
  // Comprueba que existan las variables necesarias para conectar MySQL
  for (const key of [
    'DB_HOST',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_DATABASE',
  ]) {
    if (!process.env[key]) {
      throw new Error(`Falta ${key}`);
    }
  }

  // Configura la conexión con el servidor MySQL
  return {
    type: 'mysql',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,

    // Registra las cuatro entidades que representan las tablas
    entities: [
      User,
      Category,
      Product,
      Movement,
    ],

    // Evita modificar automáticamente las tablas al iniciar
    synchronize: false,
    timezone: 'Z',
    charset: 'utf8mb4',
  };
}
