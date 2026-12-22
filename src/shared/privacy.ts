// The privacy policy: shown in Settings and written to PRIVACY.md
// (npm run privacy), so the app and the store listings never disagree.
import type { Lang } from './i18n'

export const PRIVACY_UPDATED = '2026-12-22'
export const PRIVACY_CONTACT = 'https://github.com/JeffreyCq/JAMP/issues'

const PROVIDER_POLICIES = [
  'Anthropic: https://www.anthropic.com/legal/privacy',
  'OpenAI: https://openai.com/policies/privacy-policy/',
  'Google: https://policies.google.com/privacy',
  'OpenRouter: https://openrouter.ai/privacy'
]

export interface PrivacySection {
  title: string
  text?: string
  items?: string[]
}

export interface PrivacyPolicy {
  title: string
  updated: string
  sections: PrivacySection[]
}

export const PRIVACY: Record<Lang, PrivacyPolicy> = {
  en: {
    title: 'JAMP privacy policy',
    updated: `Last updated: ${PRIVACY_UPDATED}`,
    sections: [
      {
        title: 'In short',
        text: 'JAMP works on your computer. Its developer does not collect, receive or sell any data. There are no accounts, ads, analytics or crash reports.'
      },
      {
        title: 'What stays on your computer',
        items: [
          'Your settings.',
          'The list of recent files (their names and locations).',
          'Your open tabs, including unsaved text, so they can be restored.',
          'The last JSON Schema you pasted.',
          'API keys, encrypted by your operating system. If it cannot encrypt them, they are kept only until you quit.'
        ]
      },
      {
        title: 'When data leaves your computer',
        text: 'Only if you use AI Repair, which is optional and uses your own API key. After you allow it, running AI Repair sends the whole document and your key to the provider you chose: Anthropic, OpenAI, Google, OpenRouter, or the server address you entered. "Load models" sends your key to that provider. What the provider does with that data is governed by its own terms and privacy policy.',
        items: PROVIDER_POLICIES
      },
      {
        title: 'Your choices',
        items: [
          'Withdraw the permission to send documents, or remove a key, in Settings → AI.',
          'Clear the list of recent files in Settings → Files.',
          'Delete the JAMP application data folder to erase everything JAMP has stored. Uninstalling may leave it in place.'
        ]
      },
      {
        title: 'Changes and contact',
        text: `Changes to this policy are published with new versions of JAMP. Questions: ${PRIVACY_CONTACT} (public, so do not include private data).`
      }
    ]
  },
  es: {
    title: 'Política de privacidad de JAMP',
    updated: `Última actualización: ${PRIVACY_UPDATED}`,
    sections: [
      {
        title: 'En resumen',
        text: 'JAMP funciona en tu equipo. Su desarrollador no recopila, recibe ni vende ningún dato. No hay cuentas, anuncios, analítica ni informes de fallos.'
      },
      {
        title: 'Lo que se queda en tu equipo',
        items: [
          'Tu configuración.',
          'La lista de archivos recientes (nombres y ubicaciones).',
          'Las pestañas abiertas, incluido el texto sin guardar, para poder restaurarlas.',
          'El último JSON Schema que pegaste.',
          'Las API keys, cifradas por tu sistema operativo. Si no puede cifrarlas, solo se conservan hasta que cierres la app.'
        ]
      },
      {
        title: 'Cuándo salen datos de tu equipo',
        text: 'Solo si usas la reparación con IA, que es opcional y usa tu propia API key. Después de que lo permitas, al ejecutarla se envían el documento completo y tu key al proveedor que elegiste: Anthropic, OpenAI, Google, OpenRouter o la dirección de servidor que escribiste. "Cargar modelos" envía tu key a ese proveedor. Lo que el proveedor haga con esos datos lo rigen sus propias condiciones y su política de privacidad.',
        items: PROVIDER_POLICIES
      },
      {
        title: 'Tus opciones',
        items: [
          'Retira el permiso para enviar documentos, o elimina una key, en Ajustes → IA.',
          'Vacía la lista de archivos recientes en Ajustes → Archivos.',
          'Borra la carpeta de datos de la aplicación JAMP para eliminar todo lo que JAMP ha guardado. Desinstalar puede dejarla en su sitio.'
        ]
      },
      {
        title: 'Cambios y contacto',
        text: `Los cambios a esta política se publican con las nuevas versiones de JAMP. Preguntas: ${PRIVACY_CONTACT} (es público, así que no incluyas datos privados).`
      }
    ]
  }
}

function markdownOf(policy: PrivacyPolicy): string {
  const sections = policy.sections.map(s =>
    [`## ${s.title}`, s.text, s.items?.map(i => `- ${i}`).join('\n')].filter(Boolean).join('\n\n')
  )
  return [`# ${policy.title}`, policy.updated, ...sections].join('\n\n')
}

export function privacyMarkdown(): string {
  return `${markdownOf(PRIVACY.en)}\n\n---\n\n${markdownOf(PRIVACY.es)}\n`
}
