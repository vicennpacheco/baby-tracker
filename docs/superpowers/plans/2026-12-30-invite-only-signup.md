# Diseño: altas con invitación y límite de intentos (Rama 2)

1. **Migración expand (`beta_invites` y `rate_limit_buckets`):** tablas nuevas con RLS activado y sin acceso ni políticas para `anon`/`authenticated`. Compatibles con producción actual.
2. **`beta_invites`:** guarda solo `SHA-256` del código Crockford Base32 de 10 caracteres (`code_hash` único), `max_uses`, `uses_count` (`CHECK 0 <= uses_count <= max_uses`), `expires_at` y `label` opcional.
3. **Generador CLI (`scripts/create-beta-invite.ts`):** crea un código con `crypto.randomInt`, inserta solo el hash y lo muestra una sola vez en salida estándar.
4. **Flujo sin código (`requestEmailOtp`):** llama a Supabase con `shouldCreateUser: false`. Si responde `otp_disabled`/`signup_disabled`, devuelve el mismo `ok()` que cuando envía correo, sin revelar si el email tiene cuenta.
5. **Flujo con código (`inviteCode` opcional en `/login`):** normaliza el formato antes de tocar Auth. Acepta un `beta_invites` vigente con usos libres o un `household_invites` vigente (`used_at IS NULL`, `expires_at > now` y familia con `< 2` miembros, sin consumirlo hasta `joinHousehold`).
6. **Consumo atómico de beta:** `UPDATE beta_invites SET uses_count = uses_count + 1 WHERE code_hash = $1 AND uses_count < max_uses AND expires_at > $2 RETURNING id` antes de `signInWithOtp({ shouldCreateUser: true })`, evitando carreras y oráculos con códigos de 1 uso. Si Auth falla, devuelve el uso.
7. **Código no válido:** código desconocido, caducado o agotado devuelven la misma respuesta `VALIDATION` sin consultar Auth.
8. **Cabecera IP en Vercel:** prioridad `x-vercel-forwarded-for` (cabecera de sistema de Vercel que no puede falsificar el cliente), respaldo `x-real-ip` y primer valor de `x-forwarded-for`, normalizando `::ffff:`.
9. **Almacenamiento HMAC (`rate_limit_buckets`):** `key_hash = HMAC-SHA256(RATE_LIMIT_HMAC_SECRET, scope:kind:value)` (nunca correo ni IP en claro). Secreto obligatorio con `VERCEL_ENV=production`; efímero por proceso fuera de producción.
10. **Contador atómico en Postgres:** un único `INSERT ... ON CONFLICT (key_hash) DO UPDATE` que reinicia ventana si `expires_at <= now` e incrementa si sigue vigente (`RETURNING attempts`).
11. **Ámbitos y límites (ventanas de 15 min + pausa de 60 s):** `otp_request` (15/IP, 5/correo en 15 min y 1/correo cada 60 s), `otp_verify` (20/IP, 8/correo), `household_join` (20/IP, 10/cuenta). Se comprueba IP antes que correo/cuenta para evitar agotar el cupo de terceros desde una sola IP.
12. **Limpieza:** índice en `expires_at`, borrado acotado oportunista (`LIMIT 100` de filas caducadas) y función `purgeExpiredRateLimitBuckets`.
13. **Fallo del contador (`fail-closed`):** si falla Postgres o falta el secreto en producción, se niega el intento con `UNEXPECTED` sin llamar a Auth ni a la transacción de familia; sin BD la app tampoco opera, y abrir el paso dejaría sin límite el envío de correos.
14. **Revisión frente a intentos de rodeo:**
    - *Reenvío en `CodeStep` con código de 1 uso:* el primer `signInWithOtp({ shouldCreateUser: true })` ya creó el usuario, así que reenviar sin código (`shouldCreateUser: false`) funciona sin gastar otro uso.
    - *Carrera de 2 altas con 1 uso:* el `UPDATE ... WHERE uses_count < max_uses` en Postgres solo deja ganar a una.
    - *Falsificación de `x-forwarded-for`:* `x-vercel-forwarded-for` tiene prioridad y Vercel la sobrescribe en su borde.
    - *Probing con email existente + código inválido:* el código se valida antes de consultar Auth, sin diferenciar correos.
    - *Probing con `429` de Supabase (pausa de 60 s):* nuestra pausa propia de 60 s/correo en Postgres salta antes que Auth con la misma respuesta exista o no el correo.
    - *Reutilización de un código de familia para crear cuentas:* limitado por IP (15/15 min), caducidad de 24 h, tope de 2 miembros y revocación manual.
