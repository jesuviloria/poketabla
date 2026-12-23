# PokeTabla

Clasificaciones privadas para torneos Pokémon TCG de varias tiendas. Angular y PrimeNG para la interfaz en español; Express sirve la API y la aplicación en un solo puerto.

## Arquitectura

```text
backend/
  src/
    config/         Configuración del entorno y rutas de archivos
    domain/         Validaciones, permisos, clasificaciones y datos iniciales
    repositories/   Persistencia de estado: Supabase o archivo JSON
    middlewares/    Autenticación, autorización, límites y errores HTTP
    routes/         API pública, sesión, administración de tienda y superadministración
    app.mjs         Composición de Express y servicio de Angular
    server.mjs      Punto de entrada HTTP
  tests/            Pruebas de la API y de los adaptadores
frontend/src/app/
  core/             Cliente de API, sesión, guards y modelos
  shared/           Podio, formulario de acceso por código y utilidades
  features/         Directorio, clasificación, login y paneles de administración
  app.routes.ts     Rutas públicas y privadas con carga diferida
```

Las rutas de Express aplican las reglas del dominio y acceden al estado mediante el repositorio; no dependen del mecanismo de almacenamiento. Las vistas de Angular usan los servicios de `core/` y los componentes compartidos sin importar otras funcionalidades.

## Probar localmente

Se necesita Node.js 22.12+ (rama 22) o 24 y npm.

```sh
npm ci
npm run build
DEMO_MODE=true DATA_FILE=backend/data/demo.json node backend/src/server.mjs
```

Abre **http://localhost:3000**. En **Administración → Cuentas de prueba**, los botones rellenan el inicio de sesión del superadministrador o del administrador de PokeCenter Bogotá. Para probar la vista sin cuenta, selecciona una tienda en el directorio:

| Tienda | Código de prueba |
| --- | --- |
| PokeCenter Bogotá | `PIKA2026` |
| Liga Kanto Medellín | `CHAR2026` |
| Arena Johto Cali | `MEW2026` |

Los datos iniciales se crean una sola vez por base de datos. No reutilices la base de demostración para datos reales.

## Ubicación de las tiendas

Al crear o editar una tienda en **Administración general**, elige país y estado/departamento, si existe. Puedes seleccionar una ciudad del catálogo o escribirla. Añade un lugar o dirección si deseas mostrarlo en el directorio. Las tiendas existentes conservan su ciudad y puedes completar su ubicación cuando quieras.

El servidor usa el catálogo local de [`country-state-city`](https://github.com/harpreetkhalsagtbit/country-state-city) (GPL-3.0) sin registrarte ni configurar claves. Para consultar [Country State City API](https://countrystatecity.in/) en su lugar, configura `CSC_API_KEY` como secreto del servidor. Las respuestas se guardan temporalmente en memoria y la clave no se envía al navegador.

Si usas Supabase y ya instalaste el esquema relacional, vuelve a ejecutar `supabase/schema.sql` antes de actualizar el backend. El script añade las columnas de ubicación sin reemplazar las tiendas existentes.

## Importar resultados

En el panel de tienda, crea o elige un torneo y descarga su plantilla Excel. Edita la primera hoja y sube un archivo `.xlsx`, `.xls` o `.csv` (hasta 3 MB y 5.000 filas). Incluye **Jugador** y **Puntos** (por ejemplo, **Nombre del jugador** y **Puntos totales**) entre las primeras 10 filas con contenido. **POP ID**, **Categoría**, **Victorias**, **Empates** y **Derrotas** son opcionales; las estadísticas vacías valen cero. Para conservar ceros a la izquierda del POP ID en Excel, guárdalo como texto.

- **Reemplazar tabla**: publica solo los jugadores del archivo.
- **Sumar puntos**: acumula los puntos y resultados por POP ID. Si una fila no tiene POP ID, solo coincide por nombre con jugadores que tampoco tengan POP ID. Si ese mismo archivo ya se cargó en el torneo, se pide confirmación antes de volver a sumar sus puntos.

## Uso con datos reales

No habilites `DEMO_MODE`. Configura `JWT_SECRET` (secreto aleatorio de al menos 32 bytes), `OWNER_EMAIL` y `OWNER_PASSWORD` para crear el superadministrador la primera vez. Monta el archivo indicado por `DATA_FILE` (por defecto, `backend/data/poketabla.json`) en almacenamiento persistente y respáldalo. Ejecuta una sola instancia de Express con este almacén JSON. En un despliegue, usa HTTPS y configura `TRUST_PROXY_HOPS` solo si conoces la topología del proxy. `PORT` es opcional (por defecto, 3000). Con rutas relativas de datos, usa el comando anterior desde la raíz o indica una ruta absoluta.

### PostgreSQL con Supabase

1. En el SQL Editor de tu proyecto de Supabase, ejecuta `supabase/schema.sql`. Si ya usabas `poketabla_state`, respalda la base y detén las instancias que escriben en esa tabla antes de ejecutar el script. La migración copia su contenido una sola vez y conserva la tabla antigua como respaldo de solo lectura para el rol de servicio. Arranca después la versión nueva. La tabla antigua no recibe cambios nuevos.
2. Configura `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (o la clave heredada `SUPABASE_SERVICE_ROLE_KEY`) como secretos del servidor. Para desarrollo local, copia `.env.example` a `.env` (ignorado por Git) y usa `node --env-file=.env backend/src/server.mjs`. No incluyas la clave de servidor en Angular. La aplicación conserva su autenticación actual y no necesita `SUPABASE_PUBLISHABLE_KEY` ni `SUPABASE_JWKS_URL`.
3. Si el esquema aún no tiene datos, el servidor crea la cuenta inicial y, solo con `DEMO_MODE=true`, las tiendas de prueba. Si había una cuenta en la tabla de Supabase anterior, la migración conserva sus credenciales y rol. Los datos de un **archivo JSON local** no se migran al activar Supabase.

Si no configuras ni la URL ni una clave de servidor, la aplicación sigue usando el archivo JSON. Una configuración parcial o un fallo de Supabase durante el inicio detiene el arranque en vez de escribir en otro almacén.

Cada tienda, cuenta, torneo, resultado e importación aparece en su propia fila de `public.stores`, `public.users`, `public.tournaments`, `public.standings` o `public.uploads`. La cuenta inicial se ve en `public.users` con rol `SUPER_ADMIN`, no en Supabase Auth. `public.poketabla_meta` solo guarda la revisión que coordina escrituras concurrentes. Las funciones RPC del servidor leen una instantánea y guardan cambios relacionados en una sola transacción; ni las funciones ni las tablas son accesibles con la clave publicable.

Para verificar la integración en QA, confirma que el arranque indique `Almacén de PokeTabla: Supabase`. Inicia sesión con la cuenta de superadministración de QA, crea una tienda y su administrador desde la web y revisa las nuevas filas en `stores` y `users` en el editor de Supabase. Usa la aplicación para modificar registros: las ediciones directas en el editor no pasan por el control de concurrencia del servidor.

### Despliegue en producción (Vercel + Render)

Vercel sirve Angular y reenvía `/api/*` a Express en Render. Para el navegador todo se mantiene en el dominio público de Vercel, incluidas las cookies de sesión. Supabase guarda los datos por separado.

1. **Supabase:** ejecuta [`supabase/schema.sql`](supabase/schema.sql) en el proyecto de producción antes de arrancar el backend.
2. **Render:** importa el repositorio como **Blueprint** desde la raíz para crear `poketabla-api`. En las variables del servicio, configura `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, un `JWT_SECRET` nuevo (mínimo 32 bytes), `OWNER_EMAIL` y `OWNER_PASSWORD` para la primera inicialización. Configura `APP_URL` con el origen público HTTPS del frontend (por ejemplo, `https://poketabla.vercel.app`, no el dominio de Render). `CSC_API_KEY`, `RESEND_API_KEY` y `MAIL_FROM` son opcionales para las integraciones correspondientes. No actives `DEMO_MODE` ni copies estos secretos a Vercel.
3. **Vercel:** importa el mismo repositorio con la raíz del proyecto en el directorio raíz, selecciona **Other** como preset y usa Node.js 24. [`vercel.json`](vercel.json) configura la compilación y la carpeta `frontend/dist/poketabla/browser`. Si Render asigna un dominio distinto a `poketabla-api.onrender.com`, actualiza el destino de `/api/:path*` en ese archivo. Si cambias el dominio del frontend, actualiza `APP_URL` en Render.
4. **Comprueba:** abre `/api/health` en la URL pública de Vercel y verifica que responda `{"ok":true}`. Abre `/login` directamente, inicia sesión y vuelve a cargar el panel para comprobar la cookie y las rutas. Usa un backend y una base separados para las vistas previas que necesiten acceder a la API.

### Seguridad operativa

Antes de actualizar a la versión con auditoría, vuelve a ejecutar `supabase/schema.sql`. La sesión administrativa usa una cookie HttpOnly que se marca Secure bajo HTTPS. Usa el mismo origen para el frontend y la API, y asegúrate de que el proxy reemplace el encabezado `X-Forwarded-Proto` por el protocolo real. Los clientes HTTP deben conservar la cookie que devuelve `POST /api/login`; el token ya no se incluye en el JSON.

Para las solicitudes que modifican datos, la API verifica que `Origin` (o `Referer`) coincida con el host de la solicitud o con el origen configurado en `APP_URL`. Los clientes que usan la cookie deben enviar uno de esos encabezados. Si hay un proxy, debe sobrescribir `X-Forwarded-Host` con un host de confianza o eliminarlo si conserva `Host`.

`GET /api/superadmin/audit-logs` devuelve los últimos 100 eventos al superadministrador. El registro incluye el correo y la IP de quien realiza la acción, por lo que debe mantenerse privado y sujeto a la política de retención del despliegue. No se guardan contraseñas ni tokens en ese registro. Revoca las claves que se hayan compartido y reemplázalas mediante los secretos del entorno, no en el repositorio ni en el chat.

Vuelve a ejecutar `supabase/schema.sql` antes de desplegar el cambio y la recuperación de contraseñas. Las contraseñas que asigna el superadministrador a nuevas cuentas de tienda o al restablecer una cuenta existente son temporales: la tienda debe elegir una propia antes de acceder a su panel.

Para activar la recuperación automática desde el inicio de sesión, configura en el servidor `RESEND_API_KEY`, `APP_URL` (la URL pública de PokeTabla con HTTPS) y `MAIL_FROM` (por ejemplo, `PokeTabla <cuentas@tu-dominio.com>`, con un dominio verificado en Resend). Si omites `MAIL_FROM`, se usa `onboarding@resend.dev`, que Resend limita a envíos de prueba al correo de la cuenta de Resend. El enlace se envía al correo registrado de la tienda, funciona una sola vez, vence a los 30 minutos y, tras restablecer la contraseña, se vuelve al inicio de sesión.

Sin `RESEND_API_KEY`, se mantiene la solicitud en el panel general. El superadministrador debe verificar la identidad del solicitante y compartir el enlace por un canal privado.

Con Resend configurado, PokeTabla envía un correo de bienvenida al crear un administrador para una tienda activa. El correo se envía al destinatario registrado e incluye la contraseña temporal, que deberá cambiar al iniciar sesión por primera vez. Verifica el correo del destinatario antes de crear la cuenta y no reutilices contraseñas temporales.

La app envía el HTML directamente, sin necesitar IDs de plantilla. Si quieres usar el editor de Resend, copia el contenido de [Bienvenida](docs/email-templates/bienvenida.html) o [Recuperación](docs/email-templates/recuperar-contrasena.html) y define las variables de texto que aparecen entre llaves. Para envíos directos desde esas plantillas, usa valores escapados para HTML y URLs HTTPS de tu aplicación.

## Verificación

```sh
npm run typecheck
npm run build
npm test
```

Las pruebas levantan Express con su propia base temporal y comprueban el aislamiento entre tiendas, los dos roles, las importaciones, la plantilla, la persistencia y las rutas de Angular. Las pruebas del adaptador de Supabase simulan su API de datos y no necesitan credenciales.
