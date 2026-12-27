import type { ReactNode } from "react";
import { TopBar } from "../components/TopBar.tsx";
import { readHint } from "../session/hint.ts";
import { useTitle } from "./Screen.tsx";

/** Al cambiar el texto, cambiá también la fecha. Tiene que coincidir con lo que la app hace de verdad. */
const UPDATED = "27 de diciembre de 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="prose">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Se lee sin sesión. */
export function PrivacyScreen() {
  useTitle("Privacidad");
  return (
    <>
      <TopBar title="Privacidad" back={readHint() === "yes" ? "/ajustes" : "/acceso"} />
      <main className="page">
        <p className="hint">Última actualización: {UPDATED}</p>
        <p>Vigilia guarda lo mínimo para funcionar. No vemos tu nombre, tu email ni tu contraseña. No hay publicidad ni rastreadores.</p>
        <Section title="Qué guardamos">
          <ul>
            <li>Un identificador que nos da Google, para reconocer tu cuenta. No incluye tu nombre ni tu email.</li>
            <li>Tus campañas, los lugares que marcaste, tu tripulación y tus notas.</li>
            <li>La prioridad que le pusiste a cada Habilidad.</li>
            <li>Tus sesiones, y las fechas en que creaste, usaste o cambiaste cada cosa.</li>
          </ul>
        </Section>
        <Section title="Para qué">
          <p>
            Solo para que puedas entrar y encontrar tu registro en cualquier dispositivo. No vendemos ni compartimos tus datos con fines
            comerciales.
          </p>
        </Section>
        <Section title="Quién puede ver tus notas">
          <p>
            Los demás usuarios, no. No están cifradas de punta a punta: quien administra Vigilia podría verlas en la base. No escribas datos
            sensibles.
          </p>
        </Section>
        <Section title="Dónde están">
          <p>
            En servidores de Estados Unidos, de dos proveedores: Render (la aplicación) y Neon (la base de datos). Como cualquier servicio
            web, pueden procesar datos técnicos, como tu dirección IP.
          </p>
          <p>Para entrar usamos Google, que sabe que ingresaste a Vigilia. Cada uno tiene su propia política.</p>
        </Section>
        <Section title="Dirección IP y registros">
          <p>
            Usamos tu IP unos minutos para frenar abusos y no la guardamos en la base. Los registros técnicos anotan hechos, como un ingreso
            o un error, sin tu identificador ni tus notas. Los nuestros se borran a los 7 días.
          </p>
          <p>
            También medimos cuánto usa la app cada cuenta, para que alcance para todos. Ese dato no se guarda en la base: queda en la
            memoria del servidor un día como máximo, incluso si borrás la cuenta. En la base solo queda el total diario de todos juntos.
          </p>
        </Section>
        <Section title="En tu dispositivo">
          <p>
            Usamos solo cookies necesarias: una mantiene tu sesión hasta 30 días, o 7 sin uso, y otra dura como máximo 10 minutos mientras
            entrás.
          </p>
          <p>
            También quedan tus campañas (solo su código interno), cuál usaste última, una marca de que ya entraste y las notas que falta
            guardar. Se borran al cerrar sesión o al borrar la cuenta desde este dispositivo.
          </p>
          <p>
            Si tu sesión vence, o borrás la cuenta desde otro dispositivo, las notas sin guardar quedan en este hasta que vuelvas a entrar y
            se guarden, o hasta que borres los datos del sitio. La app no se las muestra a otra cuenta.
          </p>
        </Section>
        <Section title="Tus datos son tuyos">
          <p>
            En Ajustes podés exportar tus campañas, marcas, tripulación, prioridades y notas, o borrar tu cuenta. El borrado es inmediato en la base. Puede quedar una
            copia de seguridad cifrada, que guarda quien administra Vigilia y se elimina a los 30 días como máximo. Neon puede conservar
            lo borrado unas horas más, para recuperar la base ante una falla.
          </p>
        </Section>
        <Section title="Si no podés entrar">
          <p>Como no guardamos tu email, no podemos buscar tu cuenta por vos.</p>
        </Section>
        <Section title="Cambios">
          <p>Si cambia algo importante, lo vas a ver en esta página, con la fecha nueva.</p>
        </Section>
        <Section title="Créditos">
          <ul>
            <li>App no oficial. No afiliada a Awaken Realms.</li>
            <li>ISS Vanguard y sus contenidos pertenecen a Awaken Realms.</li>
            <li>Tipografías: Jost, IBM Plex Mono y Google Sans, con licencia SIL Open Font 1.1.</li>
            <li>
              Código abierto, con licencia MIT: <a href="https://github.com/ChinoZanotti/vigilia">ver en GitHub</a>.
            </li>
          </ul>
        </Section>
      </main>
    </>
  );
}
