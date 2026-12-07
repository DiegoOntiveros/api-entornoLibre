# EntornoLibre API (Backend)

API REST para la app móvil **EntornoLibre** (Opción A: Reporte de incidencias comunitarias/escolares), construida con **Node.js + Express + Prisma ORM + PostgreSQL**.

## Estructura
- `prisma/schema.prisma` — Modelos `User` y `Report` (relación `1:N`) para PostgreSQL
- `prisma/migrations/` — Migraciones SQL generadas por Prisma
- `src/routes/auth.js` — Registro, login (bcrypt + JWT) y `/auth/me`
- `src/routes/reports.js` — CRUD de reportes (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) con validación de autor
- `src/middleware/auth.js` — Verificación de JWT (`Bearer <token>`)
- `src/middleware/upload.js` — Manejo de `multipart/form-data` en memoria (Multer)
- `src/services/storage.js` — Subida de imágenes a la nube (**Cloudinary** o **Supabase Storage**)
- `scripts/local-db.js` — PostgreSQL local embebido para desarrollo sin instalar Docker/Postgres
- `scripts/test-api.js` — Suite de pruebas automáticas end-to-end

## 1. Arrancar y probar en local

```bash
cd backend
npm install
cp .env.example .env
```

1. En una terminal, levanta PostgreSQL local:
   ```bash
   npm run db:local
   ```
2. En otra terminal, aplica las migraciones y genera Prisma Client:
   ```bash
   npm run db:generate
   npm run db:deploy
   ```
3. Ejecuta el servidor o la suite de pruebas:
   ```bash
   npm run dev        # servidor en http://localhost:3000
   npm run test:api   # pruebas completas de todos los endpoints
   ```

> Para pruebas locales sin llaves de Cloudinary/Supabase, pon `ALLOW_MOCK_STORAGE="true"` en tu `.env` local. En producción (`NODE_ENV=production`) siempre requiere credenciales reales de Cloudinary o Supabase Storage.

## 2. Endpoints

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Verifica estado de la API y conexión a PostgreSQL |
| `POST` | `/auth/register` | No | Registra usuario (`name`, `email`, `password`) → `{ token, user }` |
| `POST` | `/auth/login` | No | Inicia sesión (`email`, `password`) → `{ token, user }` |
| `GET` | `/auth/me` | JWT | Devuelve el usuario autenticado |
| `GET` | `/reports` | No | Lista reportes (filtros opcionales: `?category=&status=&search=`) |
| `GET` | `/reports/mine` | JWT | Lista reportes creados por el usuario autenticado |
| `GET` | `/reports/:id` | No | Detalle de un reporte |
| `POST` | `/reports` | JWT | Crea reporte (`multipart/form-data`: `title`, `description`, `category`, `locationText`, `image`) |
| `PUT` | `/reports/:id` | JWT (autor) | Edita reporte completo (`multipart/form-data`, incluye `status`) |
| `PATCH` | `/reports/:id` | JWT (autor) | Edición parcial (ej. solo `{ "status": "Resuelto" }`) |
| `DELETE` | `/reports/:id` | JWT (autor) | Elimina reporte |

## 3. Subir a producción (Base de datos + Imágenes + API en la nube)

### Paso A: Base de datos e imágenes (Opción recomendada: Supabase)
1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. En **Project Settings → Database → Connection string (URI)**, copia la URL de PostgreSQL (usa el *Transaction/Session pooler* o *Direct connection* con `?sslmode=require`) → esa es tu `DATABASE_URL`.
3. En **Storage**, crea un bucket llamado `reports` y márcalo como **Public bucket**.
4. En **Project Settings → API**, copia:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY`

*(Alternativa: PostgreSQL gratis en [neon.tech](https://neon.tech) + imágenes gratis en [cloudinary.com](https://cloudinary.com) usando `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.)*

### Paso B: Desplegar la API en Render
1. Sube la rama `backend` a GitHub:
   ```bash
   git push -u origin backend
   ```
2. Entra a [render.com](https://render.com) → **New + → Web Service** y conecta el repositorio seleccionando la rama `backend`:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install && npx prisma generate && npx prisma migrate deploy`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
3. Agrega las variables de entorno en Render:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = *(tu URI de Supabase o Neon)*
   - `JWT_SECRET` = *(cadena aleatoria larga)*
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET=reports` *(o las 3 variables de Cloudinary)*
4. Cuando termine el deploy, entra a `https://<tu-servicio>.onrender.com/health` y confirma que responda `{"status":"ok","database":"connected"}`.

### Paso C: Conectar la app móvil
En la raíz de la app móvil (`.env` y en EAS con `eas env:create`):
```env
EXPO_PUBLIC_API_URL=https://<tu-servicio>.onrender.com
```
