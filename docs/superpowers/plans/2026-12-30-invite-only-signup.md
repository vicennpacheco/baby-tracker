# Diseño: acceso por invitación y límite de intentos (Rama 2)

1. **Migración expand (`beta_invites` y `rate_limit_buckets`):** tablas nuevas con RLS activado y sin acceso ni políticas para `anon`/`authenticated`. Compatibles con producción actual.
2. **`beta_invites`:** guarda solo `SHA-256` del código Crockford Base32 de 10 caracteres (`code_hash` único), `max_uses`, `uses_count` (`CHECK 0 <= uses_count <= max_uses`), `expires_at` y `label` opcional.
3. **Generador CLI (`scripts/create-beta-invite.ts`):** crea un código con `crypto.randomInt`, inserta solo el hash y lo muestra una sola vez en salida estándar.
4. **Puerta real en `createHousehold` y `joinHousehold`:** crear una familia exige un código de `beta_invites` y lo consume atómicamente (`UPDATE … WHERE uses_count < max_uses AND expires_at > now RETURNING id`) dentro de la **misma transacción** que inserta la familia, el propietario y el bebé. Un fallo revierte el uso; un código de familia (`household_invites`) solo sirve para `joinHousehold`, nunca para `createHousehold`.
5. **Idempotencia en `createHousehold`:** si el usuario ya tiene familia (también ante dos envíos simultáneos del mismo usuario), la transacción se detiene o revierte cualquier incremento de uso y redirige a `/` gastando exactamente un uso.
6. **Ayuda previa en `/login` (`requestEmailOtp`):** sin código llama a Auth con `shouldCreateUser: false` devolviendo siempre `ok()` (sin revelar si el correo tiene cuenta); con código solo valida de solo lectura (`validateSignupInvite`, sin consumir) un código beta o familiar vigente para evitar correos innecesarios. El código escrito se guarda en `sessionStorage` para autorrellenar `/join/create` o `/join/code` y se borra al terminar.
7. **Cabecera IP e IPv6 `/64`:** prioridad `x-vercel-forwarded-for`, respaldo `x-real-ip` y primer valor de `x-forwarded-for`; `::ffff:` se normaliza a IPv4, IPv6 se agrupa por prefijo `/64` y entradas malformadas se descartan sin error.
8. **Almacenamiento HMAC (`rate_limit_buckets`):** `key_hash = HMAC-SHA256(RATE_LIMIT_HMAC_SECRET, scope:kind:valor)` (nunca correo ni IP en claro). Secreto obligatorio con `VERCEL_ENV=production`; efímero por proceso fuera de producción.
9. **Contador atómico en Postgres:** un único `INSERT … ON CONFLICT (key_hash) DO UPDATE` que reinicia la ventana si `expires_at <= now` e incrementa si sigue vigente (`RETURNING attempts`).
10. **Ámbitos y límites (ventanas de 15 min + pausa de 60 s):** `otp_request` (15/IP, 5/correo y 1/correo cada 60 s), `otp_verify` (20/IP, 8/correo), `household_create` (20/IP, 10/usuario) y `household_join` (20/IP, 10/usuario). Se comprueba IP antes que correo/usuario.
11. **Limpieza:** índice en `expires_at`, borrado acotado oportunista (`LIMIT 100` de filas caducadas) y `purgeExpiredRateLimitBuckets`.
12. **Fallo del contador (`fail-closed`):** si falla Postgres o falta el secreto en producción, se niega el intento con `UNEXPECTED` sin llamar a Auth ni a las transacciones de familia.
13. **Comprobaciones frente a rodeos:**
    - *Alta directa en Auth sin pasar por `/login`:* `createHousehold` y `joinHousehold` exigen código válido en servidor antes de crear o unir datos de familia.
    - *Carrera de dos usuarios con un código de 1 uso:* el `UPDATE` condicional en Postgres solo deja ganar a uno.
    - *Doble toque del mismo usuario:* re-comprobación de pertenencia bajo bloqueo de fila revierte el segundo incremento y redirige a `/`.
    - *Reenvío de OTP en `/login`:* la validación previa es de solo lectura y nunca quema invitaciones.
    - *Rotación de IPv6:* las direcciones del mismo bloque `/64` comparten contador.
    - *Pausa de 60 s y códigos inválidos:* respuestas uniformes sin diferenciar correos registrados.
