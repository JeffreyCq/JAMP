// Where people report an AI answer that was wrong or inappropriate (Microsoft
// Store policy 11.16 asks for a way to do it). Nothing from the document goes in
// the address: the person writes the report themselves.
import { t } from './i18n'

export function reportAiUrl(): string {
  const body = [
    t('AI provider:'),
    t('What was wrong:'),
    '',
    t('This page is public: do not paste private data.')
  ].join('\n')
  const query = new URLSearchParams({ title: t('AI response report'), body })
  return `https://github.com/JeffreyCq/JAMP/issues/new?${query}`
}
