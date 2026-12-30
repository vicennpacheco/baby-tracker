import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";

export { PRIVACY_POLICY_VERSION };

export type LegalSection = {
  id: string;
  title: string;
  paragraphs: readonly string[];
  items?: readonly string[];
};

const PENDING_PATTERN = /\[PENDIENTE[^\]]*\]/g;

/**
 * Plain-Spanish privacy policy for Nidly (decision 095). States only what the
 * codebase proves; owner decisions carry explicit [PENDIENTE: ...] markers
 * that block production builds until replaced.
 */
export const PRIVACY_POLICY_SECTIONS: readonly LegalSection[] = [
  {
    id: "responsable",
    title: "Quién responde de tus datos",
    paragraphs: [
      "Responsable del tratamiento: [PENDIENTE: nombre completo o razón social del responsable del tratamiento y país de residencia].",
      "Si tienes dudas sobre privacidad o quieres ejercer tus derechos, puedes escribir al correo de contacto que aparece al final de esta página.",
    ],
  },
  {
    id: "datos",
    title: "Qué datos guardamos y para qué",
    paragraphs: [
      "Nidly guarda únicamente los datos necesarios para que tú y el otro progenitor o cuidador autorizado registréis el día a día de tu bebé y los veáis sincronizados en vuestros dispositivos:",
    ],
    items: [
      "Tu cuenta: tu correo electrónico y un identificador técnico de usuario en Supabase Auth para enviarte el código de acceso de 8 dígitos y mantener tu sesión abierta mediante cookies técnicas.",
      "Tu familia: el nombre que eliges mostrar, tu rol en la familia (creador o miembro) y los códigos de invitación que generes. De cada invitación solo guardamos su resumen criptográfico (SHA-256) y su caducidad de 24 horas, nunca el código en texto plano.",
      "Tu consentimiento: la versión de esta política y la fecha y hora en la que la aceptaste.",
      "Códigos de invitación beta: para controlar las altas nuevas, guardamos solo el resumen criptográfico (SHA-256) de cada código beta, su límite y número de usos, su fecha de caducidad y una etiqueta interna opcional. Nunca guardamos el código en texto plano.",
      "Protección frente a intentos repetidos: al pedir o verificar el código de entrada y al crear o unirse a una familia, guardamos temporalmente en PostgreSQL un resumen criptográfico con clave (HMAC-SHA256) del correo, del identificador de usuario o de la dirección IP (agrupada por prefijo /64 en IPv6), junto con el contador y una ventana de 15 minutos (o 1 minuto en la pausa de envío de correo). Las filas caducadas se borran posteriormente mediante limpieza periódica acotada, sin almacenar correos ni IPs en claro.",
      "Tu bebé: nombre, fecha de nacimiento y, solo si decides indicarlo, sexo (si eliges «Prefiero no decirlo», no se guarda).",
      "Registros diarios: tomas (pecho o biberón, cantidad en ml, tipo de leche, horas y notas), pañales (tipo, color y textura de heces, hora y notas), sueño (inicio, fin y notas), crecimiento (peso, longitud y perímetro craneal) y salud (vacunas, medicamentos, dosis, número de dosis, reacciones y notas), junto con quién creó o editó cada registro.",
      "En tu dispositivo: cookies técnicas de sesión, tu preferencia de tema claro u oscuro y si ocultaste el aviso de instalación en iOS. El service worker solo guarda la pantalla «Sin conexión» y los iconos: nunca guarda datos de tu familia. No usamos analítica de terceros ni publicidad.",
    ],
  },
  {
    id: "salud-menor",
    title: "Datos de salud de un menor",
    paragraphs: [
      "Los registros de alimentación, heces, sueño, crecimiento, vacunas, medicamentos y reacciones son datos de salud de un menor (categoría especial, artículo 9 del RGPD).",
      "Tratamos estos datos únicamente con tu consentimiento explícito para ofrecerte el diario familiar sincronizado en tiempo real. Nidly no da consejo médico ni realiza diagnósticos: ante cualquier duda, consulta con tu pediatra.",
    ],
  },
  {
    id: "proveedores",
    title: "Quién trata los datos para que Nidly funcione",
    paragraphs: [
      "Nidly se apoya en tres proveedores técnicos. No vendemos tus datos ni los compartimos con redes publicitarias:",
    ],
    items: [
      "Supabase: base de datos PostgreSQL, autenticación por código al correo y señales privadas de sincronización en tiempo real (las señales solo avisan de que una tabla cambió, sin enviar registros del bebé). En la documentación del proyecto consta la región de la UE (eu-west-3, París).",
      "Vercel: alojamiento de la aplicación web y de las funciones de servidor. En la documentación del proyecto consta la región cdg1 (París, UE) para las funciones.",
      "Sentry (solo cuando está activado en el entorno): registro de excepciones técnicas de código, fijado por código exclusivamente a la región de la UE (de.sentry.io, Alemania), sin datos personales ni de salud, sin grabación de sesiones y a través de la ruta propia /monitoring.",
      "[PENDIENTE: confirmar la firma de los acuerdos de encargo de tratamiento (DPA) con Supabase, Vercel y Sentry, e indicar el proveedor SMTP empleado para enviar los códigos por correo y su región].",
    ],
  },
  {
    id: "conservacion",
    title: "Cuánto tiempo conservamos los datos",
    paragraphs: [
      "Conservamos tus datos mientras mantengas tu cuenta y tu familia activas en Nidly.",
    ],
    items: [
      "Si eres quien creó la familia y la eliminas (o eliminas tu cuenta siendo el único miembro), la familia, los datos del bebé, las invitaciones y todos sus registros se borran físicamente de la base de datos en ese momento.",
      "Si eres miembro invitado y sales de la familia o eliminas tu cuenta, tu acceso y tu registro de consentimiento se borran al instante; los registros que añadiste permanecen en la familia sin tu nombre.",
      "Los códigos de invitación pendientes caducan a las 24 horas y se eliminan si se anulan o al borrar la familia.",
      "Los contadores de límite de intentos (HMAC en PostgreSQL) caducan a los 15 minutos (1 minuto en la pausa de envío) y sus filas caducadas se eliminan posteriormente en limpiezas periódicas acotadas.",
      "[PENDIENTE: plazo de retención de copias de seguridad de la base de datos y de los registros técnicos en Supabase, Vercel y Sentry].",
      "[PENDIENTE: indicar si existe un plazo de borrado automático de cuentas inactivas].",
    ],
  },
  {
    id: "derechos",
    title: "Tus derechos",
    paragraphs: [
      "Puedes ejercer los derechos de acceso, rectificación, supresión, limitación, oposición, portabilidad y retirada de tu consentimiento en cualquier momento (retirarlo no afecta al tratamiento realizado antes de la retirada).",
      "También puedes presentar una reclamación ante la autoridad de protección de datos competente: [PENDIENTE: autoridad de control aplicable, por ejemplo la Agencia Española de Protección de Datos (AEPD)].",
    ],
  },
  {
    id: "exportar-borrar",
    title: "Cómo exportar y borrar tus datos",
    paragraphs: [
      "Puedes descargar en cualquier momento una copia en formato JSON de los datos de tu familia desde Ajustes → «Exportar datos de mi familia (JSON)», o desde la pantalla de consentimiento antes de aceptar. La exportación incluye los miembros de tu familia, tu bebé y sus registros, sin datos de invitaciones ni identificadores internos innecesarios.",
      "Puedes eliminar tu familia o eliminar tu cuenta directamente desde Ajustes → Zona peligrosa (y también desde la pantalla de consentimiento o bienvenida). Al eliminar tu cuenta también se borra tu usuario de autenticación en Supabase Auth.",
      "Si ya no tienes la app instalada, sigue las instrucciones de la página de eliminación de cuenta enlazada más abajo.",
    ],
  },
];

/**
 * Public account deletion instructions (Google Play requirement, decision 096).
 */
export const DELETE_ACCOUNT_SECTIONS: readonly LegalSection[] = [
  {
    id: "desde-app",
    title: "Eliminar tu cuenta desde Nidly (la forma más rápida)",
    paragraphs: [
      "Aunque hayas desinstalado Nidly del móvil, puedes entrar desde cualquier navegador con tu correo electrónico y el código de 8 dígitos:",
    ],
    items: [
      "Inicia sesión en /login con el correo electrónico de tu cuenta.",
      "Si ya tienes una familia, abre Más → Ajustes → Zona peligrosa y pulsa «Eliminar mi cuenta».",
      "Si aún no has aceptado la política o no perteneces a ninguna familia, verás el botón «Eliminar mi cuenta» directamente en esa pantalla.",
      "Escribe ELIMINAR para confirmar el borrado definitivo.",
    ],
  },
  {
    id: "que-se-borra",
    title: "Qué se borra y qué ocurre con tu familia",
    paragraphs: [
      "Al eliminar tu cuenta borramos tu usuario de acceso (correo y cuenta en Supabase Auth) y tu registro de consentimiento. Lo que ocurre con los datos de la familia depende de tu rol:",
    ],
    items: [
      "Si no perteneces a ninguna familia: solo se borran tu cuenta de acceso y tu consentimiento.",
      "Si eres miembro invitado: se borran tu cuenta de acceso, tu consentimiento y tu pertenencia a la familia. Los registros del bebé siguen disponibles para quien creó la familia, sin tu nombre.",
      "Si creaste la familia y eres la única persona en ella: se borran tu cuenta de acceso, tu consentimiento, la familia, los datos del bebé, las invitaciones y todos los registros.",
      "Si creaste la familia y la compartes con otra persona: para no borrar la familia por sorpresa, primero deberás decidir si eliminas la familia completa desde Ajustes (o expulsas al otro miembro) y después eliminar tu cuenta.",
      "Copias de seguridad y logs técnicos: [PENDIENTE: plazo en el que los datos desaparecen de copias de seguridad y registros técnicos de infraestructura].",
    ],
  },
  {
    id: "sin-acceso",
    title: "Si ya no puedes entrar en tu cuenta",
    paragraphs: [
      "Si no tienes acceso a la app ni puedes recibir el código de entrada, escríbenos al correo de contacto indicado más abajo desde la dirección de correo con la que te registraste en Nidly (o indicando esa dirección para que podamos verificar tu identidad) y tramitaremos la eliminación de tu cuenta.",
    ],
  },
];

/** Extracts every [PENDIENTE...] marker present in the provided sections. */
export function findPendingMarkers(
  sections: readonly LegalSection[],
): string[] {
  const markers: string[] = [];
  for (const section of sections) {
    const texts = [
      section.title,
      ...section.paragraphs,
      ...(section.items ?? []),
    ];
    for (const text of texts) {
      for (const match of text.matchAll(PENDING_PATTERN)) {
        markers.push(match[0]);
      }
    }
  }
  return markers;
}

/**
 * Prevents deploying to production while legal placeholders or the contact
 * email are still unresolved (decision 095). Runs during `next build` on
 * Vercel production (`VERCEL_ENV=production`) and in unit tests.
 */
export function assertLegalContentReadyForProduction(
  vercelEnv: string | undefined,
  contactEmail: string | undefined,
  sections: readonly LegalSection[] = [
    ...PRIVACY_POLICY_SECTIONS,
    ...DELETE_ACCOUNT_SECTIONS,
  ],
): void {
  if (vercelEnv !== "production") return;

  const pending = findPendingMarkers(sections);
  if (pending.length > 0) {
    throw new Error(
      `Cannot build for production with unresolved [PENDIENTE] markers in legal copy (${pending.length}): ${pending.join(", ")}`,
    );
  }
  if (!contactEmail?.trim()) {
    throw new Error(
      "Cannot build for production without PRIVACY_CONTACT_EMAIL configured",
    );
  }
}
