const mongoose = require('mongoose');
const { ROLES, DEFAULT_ROLE } = require('../utils/roles');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'El nombre es obligatorio'],
      trim: true,
      minlength: [2, 'El nombre debe tener al menos 2 caracteres'],
      maxlength: [100, 'El nombre no puede superar 100 caracteres'],
    },

    email: {
      type: String,
      required: [true, 'El correo es obligatorio'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        'El correo no tiene un formato valido',
      ],
    },

    passwordHash: {
      type: String,
      required: [true, 'La contrasena es obligatoria'],
      select: false,
    },

    active: {
      type: Boolean,
      default: true,
    },

    // RACE-66: rol deportivo. El registro publico siempre crea corredores.
    role: {
      type: String,
      enum: {
        values: ROLES,
        message: 'Rol no permitido',
      },
      default: DEFAULT_ROLE,
    },

    // RACE-65: avatar alojado en Cloudinary. Opcional para usuarios anteriores.
    avatar: {
      type: new mongoose.Schema(
        {
          url: { type: String, required: true, trim: true, maxlength: 500 },
          publicId: { type: String, required: true, trim: true, maxlength: 200 },
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model('User', userSchema);

module.exports = User;