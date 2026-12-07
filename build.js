const fs = require('node:fs');
const path = require('node:path');
const { clientConfig } = require('./deployment');

function build(output = path.join(__dirname, 'dist'), env = process.env) {
  // Validate before touching the build output. Never publish a localhost fallback on Vercel.
  const config = clientConfig(env);
  fs.mkdirSync(output, { recursive: true });
  const assets = ['index.html', 'style.css', 'app.js', 'rival.js', 'shared.js', 'input.js', 'favicon.svg'];
  for (const name of assets) fs.copyFileSync(path.join(__dirname, name), path.join(output, name));
  fs.writeFileSync(path.join(output, 'config.js'), `window.MUNCH_CONFIG = Object.freeze(${JSON.stringify(config)});\n`);
  return { output, assets: [...assets, 'config.js'] };
}

if (require.main === module) {
  const result = build();
  console.log(`Built ${result.assets.length} public assets in dist/.`);
}
module.exports = { build };
