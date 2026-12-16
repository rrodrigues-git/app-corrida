// Gera duas versões:
//  - dist/index.html  → ficheiro único (pré-visualização no Claude)
//  - docs/            → PWA para o GitHub Pages (manifesto, ícones, fontes locais, offline)
const fs = require('fs');
const path = require('path');
const pkg = require('./package.json');
const r = (p) => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
const assemble = (head, fonts) => r('index.template.html')
  .replace('<!--HEAD-->', () => head)
  .replace('/*FONTS*/', () => fonts)
  .replace('/*STYLES*/', () => r('styles.css'))
  .replace('/*ENGINE*/', () => r('engine.js'))
  .replace('/*DATA*/', () => r('activities.js'))
  .replace('/*FITW*/', () => r('fitworkout.js'))
  .replace('/*SYNC*/', () => r('sync.js'))
  .replace('/*APP*/', () => r('app.js').replace('__APP_VERSION__', pkg.version));

// 1) ficheiro único
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
const single = assemble(`<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">`, '');
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), single);

// 2) PWA
const out = path.join(__dirname, 'docs');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
const assets = path.join(__dirname, 'assets');
for (const f of fs.readdirSync(assets)) if (f.endsWith('.png')) fs.copyFileSync(path.join(assets, f), path.join(out, 'icons', f));
for (const f of fs.readdirSync(path.join(assets, 'fonts'))) fs.copyFileSync(path.join(assets, 'fonts', f), path.join(out, 'fonts', f));
const ff = (fam, w, file) => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(fonts/${file}) format('woff2')}`;
const fonts = [400, 500, 600, 700].map((w) => ff('Inter', w, `inter-latin-${w}-normal.woff2`))
  .concat([600, 700].map((w) => ff('Barlow Condensed', w, `barlow-condensed-latin-${w}-normal.woff2`))).join('\n');
const head = `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" href="icons/favicon.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">`;
fs.writeFileSync(path.join(out, 'index.html'), assemble(head, fonts));
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'App de corrida', short_name: 'Corrida', description: 'Planos de corrida baseados em evidência científica.',
  lang: 'pt-PT', start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
  background_color: '#0D0F14', theme_color: '#0D0F14',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
}, null, 2));
const files = ['./', './index.html', './manifest.webmanifest']
  .concat(fs.readdirSync(path.join(out, 'icons')).map((f) => './icons/' + f))
  .concat(fs.readdirSync(path.join(out, 'fonts')).filter((f) => f.endsWith('.woff2')).map((f) => './fonts/' + f));
fs.writeFileSync(path.join(out, 'sw.js'), r('sw.js').replace('__VERSION__', pkg.version + '-' + Date.now()).replace('__FILES__', JSON.stringify(files)));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('dist/index.html', (single.length / 1024).toFixed(1) + ' KB;', 'docs/ com', files.length, 'ficheiros em cache');
