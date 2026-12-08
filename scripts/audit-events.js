const fs = require('fs');
const path = require('path');

const publicDir = path.join(process.cwd(), 'public');
const htmlFiles = fs.readdirSync(publicDir).filter(f => f.endsWith('.html'));

const platformJs = fs.readFileSync(path.join(publicDir, 'js', 'platform.js'), 'utf8');
const mainJs = fs.readFileSync(path.join(publicDir, 'js', 'main.js'), 'utf8');

let totalMissing = 0;
for (const htmlFile of htmlFiles) {
  const content = fs.readFileSync(path.join(publicDir, htmlFile), 'utf8');
  
  const scriptRegex = /<script(?![^>]*\bsrc\b)[^>]*>([\s\S]*?)<\/script>/gi;
  let allScripts = platformJs + '\n' + mainJs + '\n';
  let match;
  while ((match = scriptRegex.exec(content)) !== null) {
    allScripts += match[1] + '\n';
  }

  const eventRegex = /\bon(?:click|change|submit|input)=["']([a-zA-Z0-9_$]+)\s*\(/gi;
  let evMatch;
  const missingFns = new Set();
  while ((evMatch = eventRegex.exec(content)) !== null) {
    const fnName = evMatch[1];
    if (['alert', 'confirm', 'prompt', 'switchTab', 'setDuration', 'selectDate'].includes(fnName)) continue;
    
    const hasDef = allScripts.includes('function ' + fnName) ||
                   allScripts.includes('window.' + fnName) ||
                   allScripts.includes(fnName + ' =') ||
                   allScripts.includes(fnName + '=') ||
                   allScripts.includes(fnName + ':');
    if (!hasDef) {
      missingFns.add(fnName);
    }
  }

  if (missingFns.size > 0) {
    console.warn('Missing functions in ' + htmlFile + ':', Array.from(missingFns));
    totalMissing += missingFns.size;
  } else {
    console.log(htmlFile + ': All event handlers defined OK.');
  }
}
console.log('Total missing event handler functions:', totalMissing);
