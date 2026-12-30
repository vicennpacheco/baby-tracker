import { Mail } from "lucide-react";
import type { ReactNode } from "react";

import type { LegalSection } from "@/features/privacy/policy";

type LegalSectionsProps = {
  sections: readonly LegalSection[];
  contactEmail: string | undefined;
};

export function LegalSections({
  sections,
  contactEmail,
}: LegalSectionsProps): ReactNode {
  return (
    <div className="flex flex-col gap-8">
      {sections.map((section) => (
        <section
          key={section.id}
          aria-labelledby={`section-${section.id}`}
          className="flex flex-col gap-3"
        >
          <h2
            id={`section-${section.id}`}
            className="text-lg font-semibold text-balance"
          >
            {section.title}
          </h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="leading-relaxed text-muted-foreground">
              {paragraph}
            </p>
          ))}
          {section.items && (
            <ul className="flex list-disc flex-col gap-2 pl-5 leading-relaxed text-muted-foreground">
              {section.items.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section
        aria-labelledby="section-contacto"
        className="flex flex-col gap-3"
      >
        <h2 id="section-contacto" className="text-lg font-semibold">
          Contacto
        </h2>
        {contactEmail ? (
          <a
            href={`mailto:${contactEmail}`}
            className="inline-flex min-h-12 items-center gap-2 font-medium text-foreground underline underline-offset-4"
          >
            <Mail aria-hidden className="size-5 shrink-0" />
            <span className="break-all">{contactEmail}</span>
          </a>
        ) : (
          <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">
            [PENDIENTE: configurar la variable de entorno PRIVACY_CONTACT_EMAIL
            con el correo de contacto de privacidad].
          </p>
        )}
      </section>
    </div>
  );
}
