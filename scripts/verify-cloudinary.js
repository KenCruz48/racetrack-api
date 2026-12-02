const path = require('node:path');
const fs = require('node:fs');
const { verifyCloudinary } = require('../src/config/cloudinary');

async function main() {
  if (process.argv[2]) require('dotenv').config({ path: path.resolve(process.argv[2]), quiet: true });
  const report = await verifyCloudinary();
  const output = path.resolve('evidence/generated/sprint4');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'cloudinary.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
if (require.main === module) main().catch(() => {
  console.error('No se pudo verificar Cloudinary. Revisa el archivo privado, las tres variables y el acceso al proveedor. No se muestran credenciales.');
  process.exitCode = 1;
});
