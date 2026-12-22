// End-to-end checks of the built app. Run with: npm run test:e2e
const fs = require('fs')
const path = require('path')
const { launch } = require('./harness')
const { pageHelpers } = require('./page')

async function main() {
  const missing = path.join(__dirname, '.output', 'does-not-exist.json')
  const app = await launch({ args: [missing] })
  const only = process.argv.slice(2)
  try {
    const page = pageHelpers(app)
    for (const file of fs.readdirSync(path.join(__dirname, 'specs')).sort()) {
      if (only.length && !only.some(o => file.includes(o))) continue
      console.log(`\n${file}`)
      await require(path.join(__dirname, 'specs', file))(app, page)
    }
    app.check('no console errors', app.problems, [])
  } catch (e) {
    app.check(`run finished: ${e.message}`, false, true)
  }
  const { passes, failures } = await app.close()
  console.log(`\n${passes} passed, ${failures} failed`)
  process.exit(failures ? 1 : 0)
}

main().catch(e => { console.error(e); process.exit(1) })
