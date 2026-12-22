// Microsoft Store tiles (build/appx) from build/icon.svg.
const fs = require('fs')
const path = require('path')
const { Resvg } = require('@resvg/resvg-js')

const BUILD = path.join(__dirname, '..', 'build')
const OUT = path.join(BUILD, 'appx')
const render = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()

const icon = fs.readFileSync(path.join(BUILD, 'icon.svg'))
const inline = `data:image/png;base64,${render(icon, 600).toString('base64')}`
// The icon centred on a transparent tile, taking up `share` of its height.
const tile = (width, height, share) => {
  const size = height * share
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image href="${inline}" x="${(width - size) / 2}" y="${(height - size) / 2}" width="${size}" height="${size}"/></svg>`
}

fs.mkdirSync(OUT, { recursive: true })
const tiles = [
  ['StoreLogo', 50, 50, 1],
  ['Square44x44Logo', 44, 44, 1],
  ['Square150x150Logo', 150, 150, 0.66],
  ['Wide310x150Logo', 310, 150, 0.66]
]
for (const [name, width, height, share] of tiles) {
  for (const [suffix, scale] of [['', 1], ['.scale-200', 2]]) {
    fs.writeFileSync(path.join(OUT, `${name}${suffix}.png`), render(tile(width * scale, height * scale, share), width * scale))
  }
}
// The taskbar draws this one without a coloured plate behind it.
fs.writeFileSync(path.join(OUT, 'Square44x44Logo.targetsize-256_altform-unplated.png'), render(icon, 256))
console.log('Store tiles written to build/appx')
