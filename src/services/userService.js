const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const { publicUser } = require('../utils/publicUser');
const { DEFAULT_ROLE } = require('../utils/roles');
const avatarImageService = require('./avatarImageService');
const cloudinaryService = require('./cloudinaryService');

async function registerUser(data = {}) {
  const { name, email, password } = data || {};
  if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string'
    || name.trim().length < 2 || name.trim().length > 100
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
    const error = new Error(
      'Nombre, correo y contrasena son obligatorios'
    );
    error.status = 400;
    throw error;
  }

  if (password.length < 8) {
    const error = new Error(
      'La contrasena debe tener al menos 8 caracteres'
    );
    error.status = 400;
    throw error;
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail.length > 254 || Buffer.byteLength(password, 'utf8') > 72) {
    throw Object.assign(new Error('Correo o contraseña supera la longitud permitida'), { status: 400 });
  }

  const existingUser = await User.findOne({
    email: normalizedEmail,
  });

  if (existingUser) {
    const error = new Error(
      'Ya existe un usuario con ese correo'
    );
    error.status = 409;
    throw error;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // RACE-66: el rol nunca proviene del cliente; el registro publico crea corredores.
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role: DEFAULT_ROLE,
  });

  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
  };
}

// RACE-64: actualizar unicamente campos autorizados del propio perfil.
async function updateProfile(userId, data) {
  // Validar que se reciba un objeto.
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw Object.assign(
      new Error('Datos de perfil invalidos'),
      { status: 400 }
    );
  }

  // Unicamente permitimos modificar el nombre.
  const allowedFields = ['name'];
  const receivedFields = Object.keys(data);

  if (
    receivedFields.length === 0 ||
    receivedFields.some((field) => !allowedFields.includes(field))
  ) {
    throw Object.assign(
      new Error('El perfil contiene campos no permitidos'),
      { status: 400 }
    );
  }

  // Validar el nombre recibido.
  if (
    typeof data.name !== 'string' ||
    data.name.trim().length < 2 ||
    data.name.trim().length > 100
  ) {
    throw Object.assign(
      new Error('El nombre debe tener entre 2 y 100 caracteres'),
      { status: 400 }
    );
  }

  // Actualizar exclusivamente al usuario autenticado.
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      active: true,
    },
    {
      $set: {
        name: data.name.trim(),
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    }
  );

  if (!user) {
    throw Object.assign(
      new Error('Usuario no disponible'),
      { status: 401 }
    );
  }

  // Retornar exclusivamente informacion permitida (incluye el avatar, RACE-65).
  return publicUser(user);
}

// RACE-65: eliminar un recurso sin interrumpir la respuesta. Si falla, se
// registra solo el identificador del recurso (sin secretos ni datos personales).
async function discardAvatar(publicId) {
  try {
    await cloudinaryService.destroyImage(publicId);
  } catch (error) {
    console.error('[RACE-65] Avatar pendiente de limpieza en Cloudinary', {
      publicId,
      status: error.status || 'error',
    });
  }
}

// RACE-65: sustituir el avatar del usuario autenticado.
// 1) valida y recodifica, 2) sube con un public_id generado por el servidor,
// 3) reemplaza la referencia en MongoDB de forma atomica y obtiene la anterior,
// 4) elimina solo la imagen que esta solicitud reemplazo. Asi, ante solicitudes
// simultaneas, nunca se borra la imagen vigente.
async function updateAvatar(userId, upload) {
  const image = await avatarImageService.normalizeAvatar(upload?.buffer);
  const publicId = cloudinaryService.avatarPublicId(userId);

  let stored;
  try {
    stored = await cloudinaryService.uploadImage({ buffer: image.buffer, publicId });
  } catch (error) {
    if (error.mayExist) await discardAvatar(publicId);
    throw error;
  }

  let previous;
  try {
    previous = await User.findOneAndUpdate(
      { _id: userId, active: true },
      { $set: { avatar: { url: stored.url, publicId: stored.publicId } } },
      { returnDocument: 'before', runValidators: true }
    );
  } catch (error) {
    // Compensacion: MongoDB no guardo la referencia, la imagen nueva sobra.
    await discardAvatar(stored.publicId);
    throw error;
  }

  if (!previous) {
    await discardAvatar(stored.publicId);
    throw Object.assign(new Error('Usuario no disponible'), { status: 401 });
  }

  const replaced = previous.avatar?.publicId;
  if (replaced && replaced !== stored.publicId && cloudinaryService.ownsAvatar(userId, replaced)) {
    await discardAvatar(replaced);
  }

  return publicUser({
    _id: previous._id,
    name: previous.name,
    email: previous.email,
    role: previous.role,
    avatar: stored,
  });
}

module.exports = {
  registerUser,
  updateProfile,
  updateAvatar,
};
