// Сборка автономного редактора и подключение того же кода из тестов. Только Node.js.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const templates = Object.fromEntries(['index.html','styles.css','app.js'].map(name =>
  [name,read('../public/'+name)]));
const xml = read('vendor/xml-js.min.js');
const bundle = 'const TEMPLATE='+JSON.stringify(templates)+';\n'+read('vendor/qr.js')+
  ['files','model','excel'].map(name=>read(name+'.js')).join('\n');

if (require.main === module) {
  // Данные каталога и медиа загружаются пользователем при открытии папки.
  const source = [xml,';(()=>{\n'+bundle+'\n'+read('ui.js')+'\n})();'].join('\n');
  const html = read('page.html')
    .replace('/*STYLES*/',()=>read('ui.css'))
    .replace('/*SCRIPTS*/',()=>source.replace(/<\/script/gi,'<\\/script'));
  const output = path.join(__dirname,'../admin.html');
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(output,'utf8')!==html) throw Error('Обновите admin.html командой node editor/build.cjs');
  } else fs.writeFileSync(output,html);
} else {
  const ctx={window:{}};
  vm.runInNewContext(xml,ctx);
  const api = 'makeZip,unzip,readPackage,buildFiles,projectFiles,publicCatalog,normalize,validate,content,missing,changeSet,signature,qrUrl,qrSvg,mergeGroups,groupsOf,token,newItem,membership,setGroups,copy,asBytes,textOf,utf,validMedia,attrText,attrValue,activeIds,assetPath,exportBook,importBook,readSheets,buildSheets';
  module.exports = new Function('xml2js','"use strict";\n'+bundle+'\nreturn {'+api+'};')(ctx.window.xml2js);
}
