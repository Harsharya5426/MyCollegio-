const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('--- 1. Checking all .js files ---');
function getJsFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    if (file === 'node_modules' || file === '.git') continue;
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getJsFiles(fullPath));
    } else if (file.endsWith('.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

const jsFiles = getJsFiles(process.cwd());
let jsErrors = 0;
for (const file of jsFiles) {
  try {
    const code = fs.readFileSync(file, 'utf8');
    new vm.Script(code, { filename: file });
  } catch (err) {
    console.error(`JS Syntax Error in ${file}:`, err.message);
    jsErrors++;
  }
}
console.log(`Scanned ${jsFiles.length} JS files. Errors found: ${jsErrors}`);

console.log('\n--- 2. Checking all inline scripts in public/*.html ---');
const publicDir = path.join(process.cwd(), 'public');
const htmlFiles = fs.readdirSync(publicDir).filter(f => f.endsWith('.html'));
let htmlScriptErrors = 0;

for (const htmlFile of htmlFiles) {
  const filePath = path.join(publicDir, htmlFile);
  const content = fs.readFileSync(filePath, 'utf8');
  
  const scriptRegex = /<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let scriptIndex = 0;
  while ((match = scriptRegex.exec(content)) !== null) {
    scriptIndex++;
    const scriptCode = match[1];
    if (!scriptCode.trim()) continue;
    try {
      new vm.Script(scriptCode, { filename: `${htmlFile} (script #${scriptIndex})` });
    } catch (err) {
      console.error(`HTML Inline Script Error in ${htmlFile} script #${scriptIndex}:`, err.message);
      htmlScriptErrors++;
    }
  }
}
console.log(`Scanned ${htmlFiles.length} HTML files. Inline script errors found: ${htmlScriptErrors}`);
