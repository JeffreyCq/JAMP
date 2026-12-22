import { writeFileSync } from 'fs'
import { privacyMarkdown } from '../src/shared/privacy'

writeFileSync('PRIVACY.md', privacyMarkdown())
console.log('PRIVACY.md written')
