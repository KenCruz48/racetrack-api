import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { databaseOptions } from './config/database.config';
import { User, Role } from './entities/usuario.entity';

async function seed() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password ||
    !/^[\x20-\x7E]{12,72}$/.test(password)
  ) {
    throw new Error(
      'Configure ADMIN_EMAIL y ADMIN_PASSWORD (12–72 caracteres ASCII)',
    );
  }

  const db = await new DataSource(databaseOptions()).initialize();

  try {
    const users = db.getRepository(User);

    if (await users.existsBy({ email })) {
      throw new Error(
        'El usuario ya existe; no se modifica su rol ni contraseña',
      );
    }

    await users.save({
      nombre: 'Administrador',
      email,
      password: await bcrypt.hash(password, 12),
      rol: Role.ADMIN,
    });

    console.log('Administrador creado');
  } finally {
    await db.destroy();
  }
}

seed().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
