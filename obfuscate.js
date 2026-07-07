const JavaScriptObfuscator = require('javascript-obfuscator');
const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');
const files = ['lifepay.js', 'yandex.js', 'webhook.js', 'store.js'];
const serverFile = path.join(__dirname, 'server.js');

if (!fs.existsSync(distDir)) fs.mkdirSync(distDir, { recursive: true });

const opts = {
  compact: true,
  controlFlowFlattening: true,
  deadCodeInjection: false,
  stringArray: true,
  stringArrayThreshold: 0.8,
  renameGlobals: false,
  selfDefending: true,
  disableConsoleOutput: false,
};

files.forEach((f) => {
  const code = fs.readFileSync(path.join(srcDir, f), 'utf-8');
  const result = JavaScriptObfuscator.obfuscate(code, opts);
  fs.writeFileSync(path.join(distDir, f), result.getObfuscatedCode(), 'utf-8');
  console.log(`Obfuscated: ${f}`);
});

let serverCode = fs.readFileSync(serverFile, 'utf-8');
serverCode = serverCode.replace(/require\('\.\/src\//g, "require('./");
const serverResult = JavaScriptObfuscator.obfuscate(serverCode, opts);
fs.writeFileSync(path.join(distDir, 'server.js'), serverResult.getObfuscatedCode(), 'utf-8');
console.log('Obfuscated: server.js');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
delete pkg.scripts.postinstall;
delete pkg.scripts.build;
delete pkg.devDependencies;
fs.writeFileSync(path.join(distDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf-8');
console.log('Copied: package.json (cleaned)');

console.log('\nDone. Run with: node dist/server.js');
