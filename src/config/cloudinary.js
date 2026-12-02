function cloudinaryConfig(env = process.env) {
  const cloud_name = env.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = env.CLOUDINARY_API_KEY?.trim();
  const api_secret = env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud_name || !api_key || !api_secret || !/^[a-z0-9_-]+$/i.test(cloud_name)) {
    throw new Error('Completa CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET en el backend.');
  }
  return { cloud_name, api_key, api_secret, secure: true };
}

async function verifyCloudinary({ env = process.env, request = fetch } = {}) {
  const config = cloudinaryConfig(env);
  const response = await request(`https://api.cloudinary.com/v1_1/${config.cloud_name}/ping`, {
    headers: { Authorization: `Basic ${Buffer.from(`${config.api_key}:${config.api_secret}`).toString('base64')}` },
    signal: AbortSignal.timeout(15000),
  });
  // Do not echo the provider's error body, which can reflect private inputs.
  if (!response.ok) throw new Error(`Cloudinary rechazó la comprobación (HTTP ${response.status}).`);
  const body = await response.json();
  if (body.status !== 'ok') throw new Error('Cloudinary no confirmó disponibilidad.');
  return { status: 'passed', cloudName: config.cloud_name, checkedAt: new Date().toISOString() };
}

module.exports = { cloudinaryConfig, verifyCloudinary };
