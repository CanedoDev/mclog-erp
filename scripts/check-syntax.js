const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');
const root = path.resolve(__dirname,'..');
const scope = process.argv[2] || 'all';
let count = 0;
function walk(dir) {
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    if(['node_modules','dist','.git','storage','private','.runtime'].includes(entry.name)) continue;
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) walk(file);
    else if(/\.(jsx?|mjs|cjs)$/.test(entry.name)) {
      try { parse(fs.readFileSync(file,'utf8'),{sourceType:'unambiguous',plugins:['jsx']});count++; }
      catch(error) { console.error(`${path.relative(root,file)}:${error.loc?.line||1} — ${error.reasonCode||'SYNTAX_ERROR'}`);process.exitCode=1; }
    }
  }
}
walk(scope==='all'?root:path.join(root,scope));
console.log(`${count} arquivos JS/JSX analisados${process.exitCode?' com falhas':''}.`);
