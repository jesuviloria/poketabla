# PokeTabla

**PokeTabla es y seguirá siendo una aplicación de código abierto (open source), sin ánimo de lucro, creada para las comunidades y tiendas de Pokémon TCG.**

Este repositorio contiene el frontend en Angular y PrimeNG para consultar clasificaciones privadas, importar resultados de torneos y administrar tiendas. El código de la API, el esquema de Supabase y las plantillas de correo están en [`jesuviloria/poketabla-api`](https://github.com/jesuviloria/poketabla-api).

## Arquitectura

- [`src/`](src/): aplicación Angular, rutas y componentes.
- [`public/`](public/): archivos estáticos.
- [`functions/`](functions/): proxy de Cloudflare Pages. Reenvía `/api/*` a la API en Render para que el navegador use el mismo origen para la web y la cookie de sesión.
- [`tests/`](tests/): pruebas del proxy de Cloudflare Pages.

## Probar localmente

Se necesita Node.js 22.12+ (rama 22) o 24 y npm.

1. En una terminal, arranca [PokeTabla API](https://github.com/jesuviloria/poketabla-api#desarrollo-local) en el puerto 3000. Para una base nueva de demostración, ejecuta allí `DEMO_MODE=true APP_URL=http://localhost:4200 npm start` después de instalar las dependencias. No uses datos ni secretos de producción.
2. En otra terminal, desde la raíz de este repositorio:

   ```sh
   npm ci
   npm start
   ```

3. Abre **http://localhost:4200**. El servidor de Angular reenvía `/api/*` a `http://127.0.0.1:3000`. En **Administración → Cuentas de prueba**, los botones rellenan el inicio de sesión cuando la API usa el modo de demostración. Para probar la consulta de clasificaciones sin cuenta:

| Tienda | Código de prueba |
| --- | --- |
| PokeCenter Bogotá | `PIKA2026` |
| Liga Kanto Medellín | `CHAR2026` |
| Arena Johto Cali | `MEW2026` |

## Ubicación de las tiendas

Al crear o editar una tienda en **Administración general**, elige país y estado/departamento, si existe. Puedes seleccionar una ciudad del catálogo o escribirla. Añade un lugar o dirección si deseas mostrarlo en el directorio. Las tiendas existentes conservan su ciudad y puedes completar su ubicación cuando quieras.

## Importar resultados

En el panel de tienda, crea o elige un torneo y descarga su plantilla Excel. Edita la primera hoja y sube un archivo `.xlsx`, `.xls` o `.csv` (hasta 3 MB y 5.000 filas). Incluye **Jugador** y **Puntos** (por ejemplo, **Nombre del jugador** y **Puntos totales**) entre las primeras 10 filas con contenido. **POP ID**, **Categoría**, **Victorias**, **Empates** y **Derrotas** son opcionales; las estadísticas vacías valen cero. Para conservar ceros a la izquierda del POP ID en Excel, guárdalo como texto.

- **Reemplazar tabla**: publica solo los jugadores del archivo.
- **Sumar puntos**: acumula los puntos y resultados por POP ID. Si una fila no tiene POP ID, solo coincide por nombre con jugadores que tampoco tengan POP ID. Si ese mismo archivo ya se cargó en el torneo, se pide confirmación antes de volver a sumar sus puntos.

## Despliegue en Cloudflare Pages

1. Despliega [`jesuviloria/poketabla-api`](https://github.com/jesuviloria/poketabla-api#despliegue-render--supabase--resend) en Render con el Blueprint de **ese** repositorio.
2. En **Workers & Pages**, crea un proyecto **Pages** y conecta `jesuviloria/poketabla` para desplegar el frontend. Usa estos ajustes:

   | Ajuste | Valor |
   | --- | --- |
   | Directorio raíz | Raíz del repositorio (deja el campo vacío) |
   | Comando de compilación | `npm run build` |
   | Directorio de salida | `dist/poketabla/browser` |
   | Variable `NODE_VERSION` | `24.22.3` |
   | Variable `API_ORIGIN` | `https://<tu-backend>.onrender.com` (sin `/api`) |

3. En Render, configura `APP_URL` con el origen HTTPS público del frontend, por ejemplo `https://poketabla.com`. Guarda las credenciales de Supabase y Resend solo en Render. Si usas vistas previas de Pages, conéctalas a un backend y una base de datos separados de producción.
4. Desde el dominio del frontend, verifica que `/api/health` responda `{"ok":true}`. Abre `/login` directamente, inicia sesión y recarga el panel para comprobar que la sesión se conserva.

## Verificación

```sh
npm run typecheck
npm run build
npm test
```

El build escribe `dist/poketabla/browser/index.html`. Las pruebas del proxy simulan la API; no requieren Render ni una base de datos.

## Licencia

PokeTabla es y seguirá siendo un proyecto de código abierto, sin ánimo de lucro, creado para las comunidades y tiendas de Pokémon TCG. Su código se publica bajo la [licencia MIT](LICENSE). El compromiso del proyecto con la comunidad no añade restricciones a la licencia.
