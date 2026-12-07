const crypto = require('crypto');
const { v2: cloudinary } = require('cloudinary');

function hasCloudinaryConfig() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function hasSupabaseConfig() {
  return Boolean(
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

function uploadToCloudinary(file) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'entornolibre/reports',
        resource_type: 'image',
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve(result.secure_url);
      }
    );

    stream.end(file.buffer);
  });
}

async function uploadToSupabase(file) {
  const baseUrl = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const bucket = process.env.SUPABASE_BUCKET || 'reports';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const ext = (file.originalname?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const filePath = `reports/${Date.now()}-${crypto.randomUUID()}.${ext}`;

  const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${filePath}`;
  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': file.mimetype || 'image/jpeg',
      'x-upsert': 'false',
    },
    body: file.buffer,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Error subiendo imagen a Supabase Storage (${response.status}): ${detail}`);
  }

  return `${baseUrl}/storage/v1/object/public/${bucket}/${filePath}`;
}

async function uploadImage(file) {
  if (!file) return null;

  if (hasCloudinaryConfig()) {
    return uploadToCloudinary(file);
  }

  if (hasSupabaseConfig()) {
    return uploadToSupabase(file);
  }

  if (process.env.ALLOW_MOCK_STORAGE === 'true' && process.env.NODE_ENV !== 'production') {
    console.warn('[storage] Sin credenciales de Cloudinary/Supabase: devolviendo URL de prueba local.');
    const id = crypto.randomBytes(4).toString('hex');
    return `https://placehold.co/800x600/1E40AF/FFFFFF/png?text=EntornoLibre+${id}`;
  }

  const err = new Error(
    'Almacenamiento en la nube no configurado. Define las variables de Cloudinary o Supabase Storage en el servidor.'
  );
  err.statusCode = 500;
  throw err;
}

module.exports = {
  uploadImage,
};
