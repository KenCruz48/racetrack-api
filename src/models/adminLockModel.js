const mongoose = require('mongoose');

// RACE-68: documento de serialización para los cambios administrativos de
// usuarios. Cada transacción que modifica un usuario incrementa el mismo
// documento; MongoDB detecta el conflicto de escritura y obliga a que dos
// cambios simultáneos se apliquen uno después del otro (el segundo se
// reintenta y vuelve a comprobar los permisos con los datos ya confirmados).
// No contiene datos personales: solo un contador.
const adminLockSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    version: { type: Number, default: 0 },
  },
  { versionKey: false, collection: 'adminlocks' }
);

module.exports = mongoose.model('AdminLock', adminLockSchema);
