
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  // Inicia NestJS utilizando el módulo principal
  const app = await NestFactory.create(AppModule);

  // Agrega /api al inicio de todos los endpoints
  app.setGlobalPrefix('api');

  // Valida los datos recibidos y rechaza propiedades no permitidas
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      forbidUnknownValues: true,
      skipNullProperties: false,
    }),
  );

  // Configura la documentación de Swagger y la autenticación Bearer
  const config = new DocumentBuilder()
    .setTitle('StockMaster')
    .setDescription(
      'Inventario y trazabilidad. Solo BODEGUERO registra movimientos.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  // Publica Swagger en la ruta /docs
  SwaggerModule.setup(
    'docs',
    app,
    SwaggerModule.createDocument(app, config),
  );

  // Inicia el servidor en el puerto 3000 por defecto
  await app.listen(
    Number(process.env.PORT || 3000),
    '127.0.0.1',
  );
}

bootstrap().catch(error => {
  console.error(error);
  process.exit(1);
});
