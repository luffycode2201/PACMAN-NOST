const fs = require('node:fs');
const path = require('node:path');
const { clientConfig } = require('./deployment');

function build(output = path.join(__dirname, 'dist'), env = process.env) {
  // Validate before touching the build output. Never publish a localhost fallback on Vercel.
  const config = clientConfig(env);
  fs.mkdirSync(output, { recursive: true });
  const assets = ['index.html', 'style.css', 'refresh.css', 'mobile.css', 'mobile.js', 'app.js', 'rival.js', 'shared.js', 'engine.js', 'solo.js', 'input.js', 'netcode.js', 'connection.js', 'experience.js', 'favicon.svg'];
  for (const name of assets) fs.copyFileSync(path.join(__dirname, name), path.join(output, name));
  // Establish the game-service TLS connection while the browser parses the UI.
  if (config.apiBaseUrl) {
    const htmlPath = path.join(output, 'index.html');
    const html = fs.readFileSync(htmlPath, 'utf8').replace('</head>', `<link rel="preconnect" href="${config.apiBaseUrl}"></head>`);
    fs.writeFileSync(htmlPath, html);
  }
  fs.writeFileSync(path.join(output, 'config.js'), `window.MUNCH_CONFIG = Object.freeze(${JSON.stringify(config)});\n`);
  return { output, assets: [...assets, 'config.js'] };
}

if (require.main === module) {
  const result = build();
  console.log(`Built ${result.assets.length} public assets in dist/.`);
}
module.exports = { build };
