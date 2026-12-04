# StockMaster

API REST académica con NestJS, MySQL/TypeORM, JWT mediante Passport, bcrypt, DTOs, class-validator, Guards y Swagger.

## Puesta en marcha

Requiere Node.js 22 o superior y Docker Compose (o MySQL 8.4 existente).

```powershell
Copy-Item .env.example .env
# Editar .env: cambiar contraseñas y JWT_SECRET por un secreto aleatorio.
npm ci
docker compose up -d --wait
npm run build
npm run seed:admin
npm start
```

Swagger: http://localhost:3000/docs. API: http://localhost:3000/api. El servidor escucha en localhost. Para acceder desde otra máquina debe adaptarse la dirección de escucha y la configuración de red.

Con MySQL existente, crear la base indicada en `.env` y ejecutar `schema.sql` dentro de ella con un administrador de base de datos. El usuario de aplicación debe tener permisos SELECT, INSERT, UPDATE y DELETE sobre esa base. `synchronize` está desactivado: la estructura se crea explícitamente con SQL. En Docker el SQL solo se ejecuta al inicializar un volumen vacío; no vuelve a ejecutarse en reinicios.

## Análisis y MER

Usuario identifica al responsable y su rol; producto contiene los datos comerciales y el saldo actual; categoría agrupa productos; movimiento registra cada entrada o salida de forma permanente. Cada producto empieza con stock cero. El precio se recibe y devuelve como texto decimal para conservar precisión.

```mermaid
erDiagram
 USUARIOS ||--o{ MOVIMIENTOS : registra
 PRODUCTOS ||--o{ MOVIMIENTOS : recibe
 CATEGORIAS ||--o{ PRODUCTOS : clasifica
 USUARIOS {
  int id PK
  varchar nombre
  varchar email UK
  varchar password_hash
  enum rol
 }
 CATEGORIAS {
  int id PK
  varchar nombre UK
 }
 PRODUCTOS {
  int id PK
  varchar nombre
  text descripcion
  decimal precio
  int stock
  int categoriaId FK
  boolean activo
 }
 MOVIMIENTOS {
  int id PK
  enum tipo
  int cantidad
  datetime fecha
  int productoId FK
  int usuarioId FK
 }
```

## Permisos

| Acción | ADMIN | BODEGUERO | CONSULTOR |
|---|---|---|---|
| Consultar productos, categorías y movimientos | Sí | Sí | Sí |
| Crear productos | Sí | Sí | No |
| Actualizar o eliminar productos | Sí | No | No |
| Crear categorías y asignar roles | Sí | No | No |
| Registrar entradas y salidas | No | Sí | No |

Se respetan los roles expresos del enunciado: ADMIN no hereda automáticamente las funciones de BODEGUERO. Registro y login son públicos. El registro siempre crea CONSULTOR y rechaza el campo `rol`. El primer administrador se crea con el comando local `seed:admin`; no hay endpoint público para elevar permisos. Los roles se consultan en base de datos en cada petición, por lo que sus cambios se aplican con tokens ya emitidos.

## Rutas

| Método | Ruta (prefijo `/api`) | Uso |
|---|---|---|
| POST | /auth/register | Registro |
| POST | /auth/login | JWT válido por una hora |
| GET | /auth/me | Usuario autenticado |
| PATCH | /usuarios/:id/rol | Asignar rol |
| POST / GET | /categorias | Crear / listar |
| POST / GET | /productos | Crear / listar |
| GET / PATCH / DELETE | /productos/:id | Consultar / actualizar / eliminar |
| POST / GET | /movimientos | Registrar / listar |
| GET | /productos/:id/movimientos | Historial, incluso de productos eliminados |

Las listas aceptan `?page=1&limit=20` (máximo 100) y devuelven un arreglo. Los errores siguen el formato de NestJS: 400 para datos inválidos, 401 sin autenticación, 403 sin permiso, 404 si no existe y 409 para duplicados, stock insuficiente o eliminación con existencias.

## Prueba guiada con Swagger

1. Login con el ADMIN configurado y copiar `access_token`. Pulsar **Authorize** e introducir el token.
2. Crear una categoría con `{"nombre":"Tecnología"}`.
3. Crear producto con `{"nombre":"Teclado","descripcion":"USB","precio":"45000.00","categoriaId":1}`. Ajustar IDs según respuestas.
4. Registrar un usuario con `{"nombre":"Operador","email":"operador@example.com","password":"Password12345!"}`. Anotar su ID.
5. Como ADMIN, PATCH `/usuarios/:id/rol` con `{"rol":"BODEGUERO"}`.
6. Login del operador y cambiar el token de Swagger.
7. POST `/movimientos` con `{"tipo":"entrada","cantidad":10,"productoId":1}`. Después registrar una salida de 4; saldo esperado: 6.
8. Intentar salida de 7: debe responder 409 y conservar saldo 6, sin registrar movimiento.
9. Intentar enviar `stock` al crear o actualizar producto: debe responder 400. CONSULTOR debe recibir 403 al intentar crear productos o movimientos.
10. Consultar historial y verificar responsable, fecha y producto. Para eliminar, registrar la salida del saldo restante y usar el token ADMIN.

## Integridad y decisiones

La lectura con `pessimistic_write`, actualización de stock y creación del movimiento ocurren en una única transacción InnoDB. Las operaciones concurrentes sobre un producto se serializan y un error revierte todos los cambios. Fecha y responsable provienen del servidor, nunca del cuerpo enviado por el cliente. No existen endpoints para editar o borrar movimientos; las correcciones se realizan con movimientos compensatorios. No se permite stock inicial desde productos.

DELETE marca el producto como inactivo y exige stock cero. El producto desaparece de consultas normales y no admite nuevos movimientos, pero su historial permanece disponible. Las claves foráneas impiden eliminar físicamente registros referenciados. Los hashes no se seleccionan en consultas normales ni se devuelven al registrar usuarios.

## Validación

```powershell
npm run build
npm test
```

Las pruebas comprueban cálculo y límites, rechazo de stock insuficiente, uso del bloqueo y de la transacción mediante dobles de prueba, y validación de campos prohibidos y actualizaciones parciales. No sustituyen pruebas de integración contra MySQL. Para verificar concurrencia real, con saldo 6 enviar simultáneamente dos salidas de 4: una debe lograr 201 y la otra 409, con saldo final 2 y un solo nuevo movimiento.

La aplicación es una entrega académica local. Antes de exponerla públicamente, añadir HTTPS, limitación de intentos de login, gestión de secretos y una estrategia de revocación de tokens y recuperación de cuentas.

Referencias: [NestJS Passport](https://docs.nestjs.com/recipes/passport), [NestJS autorización](https://docs.nestjs.com/security/authorization), [TypeORM transacciones](https://typeorm.io/docs/advanced-topics/transactions/).


## Estructura modular (refactorización)

- `src/auth/`: autenticación, JWT y registro.
- `src/usuarios/`: control de roles y entidad User.
- `src/productos/`: endpoints, DTOs y entidad Product.
- `src/categorias/`: endpoints, DTOs y entidad Category.
- `src/movimientos/`: endpoints, DTOs y entidad Movement.
- `src/inventario/`: servicio compartido de reglas de inventario y transacciones.
- `src/common/`: Guards, decoradores y paginación.
- `src/config/`: configuración TypeORM.

Se mantienen los endpoints `/api/*` y la documentación Swagger en `/docs`.
No se cambia `schema.sql` ni la lógica de negocio.

### Validación después de reemplazar el código original

```powershell
npm ci
npm run build
npm test
npm run start:dev
```

La prueba real con MySQL y Swagger debe realizarse en el entorno local.
Conservar el archivo `.env` original (no incluirlo en archivos compartidos).


## Organización final de carpetas

- `src/entities/`: entidades TypeORM centralizadas (usuarios, productos, categorías, movimientos).
- `src/dto/`: DTOs y validación de datos centralizados.
- `src/security/guards/`: Guards JWT y roles.
- `src/security/decorators/`: decoradores personalizados.
- `src/security/strategies/`: estrategia Passport JWT.
- `src/auth/`: registro, login y servicio JWT.
- `src/usuarios/`, `src/productos/`, `src/categorias/`, `src/movimientos/`: controladores y módulos específicos.
- `src/inventario/`: servicio compartido para operaciones de inventario atómicas.

La estructura conserva las rutas REST, lógica y pruebas originales.

### Verificación

```powershell
npm ci
npm run build
npm test
npm run start:dev
```

Copia tu `.env` privado desde la versión anterior. No publiques ese archivo.
