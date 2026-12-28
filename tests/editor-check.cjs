'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const M=require('../editor/build.cjs');
function folder(folder){
 return new Map(fs.readdirSync(folder,{recursive:true}).filter(x=>fs.statSync(folder+x).isFile()).map(x=>[x,fs.readFileSync(folder+x)]))
}
const dir=folder('public/'),init=M.readPackage(dir),{catalog:c,assets,base}=init;
const tests=[];
function test(title,callback){tests.push([title,callback]);}
const make=p=>M.buildFiles(p,assets),changed=(obj,a=assets)=>[...M.changeSet(M.buildFiles(obj,a),base).changed.keys()].sort();
test('Файлы исходного сайта не считаются изменениями',()=>{assert.equal(dir.size,294);assert.equal(assets.size,284);assert.deepEqual(changed(c),[]);assert.deepEqual(M.validate(c,assets),{errors:[],warnings:[]})});
test('Однофайловый каталог версии 2 преобразуется без потерь',()=>{
 const v=M.copy(c);delete v.layout;v.schemaVersion=2;
 const legacy=new Map(dir);legacy.set('data/catalog.json',M.utf.encode(JSON.stringify(v)));
 for(const k of ['products','reviews','groups','stands','attributes'])legacy.delete('data/'+k+'.json');
 const old=M.readPackage(legacy);assert.deepEqual(changed(old.catalog,old.assets),[])
});
test('Изменение только характеристики',()=>{const v=M.copy(c);v.products[0].attributes.powerW=9;assert.deepEqual(changed(v),['data/products.json'])});
test('Изменение текста отзыва',()=>{const v=M.copy(c);v.products[0].reviews[0].quote='Другой текст';assert.deepEqual(changed(v),['data/reviews.json'])});
test('Состав и порядок стенда',()=>{const v=M.copy(c);M.membership(v.stands.small,v.products[23].id,true);v.stands.small.uniqueProductIds.reverse();assert.deepEqual(changed(v),['data/stands.json'])});
test('Замена упаковки, обновление поверх исходного сайта, список удаления',async()=>{
 const v=M.copy(c),p=v.products.find(x=>x.purchase.showPackage);
 const old=p.media.package,next='assets/editor/new_pack.jpg',a=new Map(assets);
 a.set(next,a.get([...a.keys()].find(n=>n.endsWith('.jpg')&&n!==old)));p.media.package=next;
 const site=M.buildFiles(v,a),diff=M.changeSet(site,base);
 assert.deepEqual([...diff.changed.keys()].sort(),[next,'data/products.json']);assert.deepEqual(diff.obsolete,[old]);
 const merged=M.readPackage(new Map([...dir,...await M.unzip(M.makeZip(diff.changed))]));
 assert.equal(merged.catalog.products.find(x=>x.id===p.id).media.package,next);
 assert.deepEqual(M.validate(merged.catalog,merged.assets).errors,[]);
});
test('Удаление скрытых позиций и исключение частных данных',()=>{
 const v=M.copy(c),x=v.products[2];x.status='archived';x.name='Секретный черновик';v.stands.medium.archived=true;
 const map=make(v),z=M.readPackage(map);
 assert.ok(!z.catalog.products.some(p=>p.id===x.id));assert.ok(!z.catalog.stands.medium);assert.ok(z.catalog.retiredStands.includes('medium'));
 assert.ok(!map.has(x.media.product));assert.ok(!map.has('admin.html')&&!map.has('project.json'));
 assert.ok(![...map].filter(([p])=>p.endsWith('.json')).some(([,b])=>M.textOf(b).includes('Секретный черновик')));
});
test('Сохранение ZIP проекта, черновиков и основы сравнения',async()=>{
 const v=M.copy(c),x=M.newItem('Б0101400','Новый товар');v.products.push(x);v.products[0].name='Новое название';
 const project=await M.unzip(M.makeZip(M.projectFiles(v,assets,base))),read=M.readPackage(project);
 assert.deepEqual(read.catalog,v);assert.deepEqual(read.base,base);
 assert.deepEqual(changed(read.catalog,read.assets),['data/products.json']);
});
test('Переименование группы и объединение с удалением повторов',()=>{
 const v=M.copy(c);v.groups[1].label='Вкладка';assert.deepEqual(changed(v),['data/groups.json']);
 const x=v.products[0];M.setGroups(x,['lamps_e27','luminaires','cables']);M.mergeGroups(v,['lamps_e27','luminaires'],'luminaires');
 assert.deepEqual(x.groupIds,['luminaires','cables']);assert.ok(v.products.every(a=>!a.groupIds.includes('lamps_e27')));assert.deepEqual(M.validate(v,assets).errors,[]);
});
test('Предупреждения, ошибки файлов и сверка отчёта',()=>{
 const v=M.copy(c);const x=v.products[0];const a=new Map(assets);a.delete(x.media.product);
 assert.ok(M.validate(v,a).errors.some(e=>e.id===x.id));
 assert.equal(c.products.filter(x=>M.missing(x).length).length,21);
 assert.equal(c.products.filter(x=>!M.content(x).pack).length,18);
 for(const [k,total] of Object.entries({photo:28,text:49,video:26,audio:28}))assert.equal(c.products.reduce((n,x)=>n+Number(M.content(x)[k]),0),total);
});
test('Новая характеристика, число, диапазон и логическое значение',()=>{
 assert.equal(M.attrValue({type:'num'},'1,75'),1.75);assert.deepEqual(M.attrValue({type:'range'},'15-17'),{min:15,max:17});assert.throws(()=>M.attrValue({type:'range'},'40-15'));assert.equal(M.attrValue({type:'bool'},'Нет'),false);
 const v=M.copy(c);v.attributes.push({key:'newattr',type:'text',label:'Новый параметр',unit:'',section:'more'});assert.deepEqual(changed(v),['data/attributes.json']);
});
test('Выгрузка XLSX и обратное чтение',async()=>{
 for(const b of [M.exportBook(c)]){
   const data=await M.readSheets(b),fresh=M.importBook(c,data);
   assert.equal(Object.keys(data).length,8);assert.equal(fresh.changed,0);assert.deepEqual(fresh.catalog,c);
 }
 const report=await M.readSheets(M.exportBook(c,true));assert.equal(report['Контроль'].length,29);
});
test('Импорт изменённой книги, новая модель и явное удаление отзыва',async()=>{
 let data=await M.readSheets(M.exportBook(c));
 data['Товары'][1][2]='Товар в тесте';data['Товары'].push(['Арт-1','','Пополнение']);
 data['Отзывы'][1][11]='Да';data['Характеристики'][1][2]='20,5';
 data['Состав'][1][2]='Нет';data['Разделы'][1][1]='Все товары';data['Стенды'][2][1]='Другой стенд';
 const v=M.importBook(c,data).catalog;
 assert.equal(v.products.at(-1).status,'draft');assert.equal(v.products[0].attributes.powerW,20.5);assert.equal(v.products[0].name,'Товар в тесте');
 assert.equal(v.products[0].reviews.length,c.products[0].reviews.length-1);assert.equal(v.groups[0].label,'Все товары');assert.ok(!v.stands.small.uniqueProductIds.includes(v.products[0].id));assert.deepEqual(M.validate(v,assets).errors,[]);
 assert.equal(c.products.length,28);assert.notEqual(c.products[0].name,v.products[0].name);
});
test('Проверка формата книги, защита от перепутанных столбцов, дубликатов, неполного архива',async()=>{
 const data=await M.readSheets(M.exportBook(c));
 data['Товары'].push(data['Товары'][1]);assert.throws(()=>M.importBook(c,data),/Повторяется/);data['Товары'].pop();data['Состав'][0].reverse();
 assert.throws(()=>M.importBook(c,data),/структура/);assert.throws(()=>M.readPackage(new Map([['data/products.json',dir.get('data/products.json')]])));
 await assert.rejects(M.unzip(M.makeZip(new Map([['../нельзя.txt','123']]))));
});
test('Все QR-ссылки и SVG на трёх стендах',()=>{
 const urls=[];for(const [k,s] of Object.entries(c.stands))for(const id of ['',...s.uniqueProductIds]){
   const url=M.qrUrl('https://example.ru/stands/',k,id);const svg=M.qrSvg(url);urls.push({url,svg});
 }
 assert.equal(urls.length,55);assert.ok(urls.some(x=>x.url==='https://example.ru/stands/?stand=small&sku=B0061430'));
 assert.throws(()=>M.qrUrl('','small'));assert.throws(()=>M.qrUrl('https://example.ru/stands/?x=1','small'));
 assert.ok(urls.every(x=>x.svg.startsWith('<svg')));
});
function embedded(){
 const nodes=Object.create(null),node=(id)=>nodes[id]??={id,innerHTML:'',textContent:'',handlers:{},addEventListener(k,v){this.handlers[k]=v},append(){},click(){},remove(){},showModal(){},setAttribute(){},replaceChildren(...args){this.children=args}};
 const window=node('window'),document=node('document');document.getElementById=node;document.body=node('body');document.createElement=k=>node('tmp'+k);
 window.scrollTo=()=>{};
 const ctx=vm.createContext({document,URL,URLSearchParams,Blob,TextDecoder,TextEncoder,Uint8Array,DataView,DecompressionStream,console,crypto,setTimeout:()=>{},clearTimeout(){},scrollTo(){},addEventListener(){},alert(v){throw Error(v)},confirm(){return true},prompt(){return 'N'},data:dir});
 ctx.window=ctx;
 const html=fs.readFileSync('admin.html','utf8');
 const js=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>')).replace(/\}\)\(\);\s*$/,`window.api={go,showProduct,render,readSheets,exportBook,importBook,previewSite,open(){({catalog:c,assets,base,source}=readPackage(window.data));stand=qstand='small';go('items')},run:s=>eval(s)};})();`);
 vm.runInContext(js,ctx);return {a:ctx.api,nodes,doc:()=>nodes.workspace.innerHTML};
}
test('Запуск встроенного JS, все разделы редактора и 168 вкладок',async()=>{
 const {a,doc,nodes}=embedded();assert.ok(doc().includes('Выбрать папку сайта'));a.open();
 assert.equal(typeof a.readSheets,'function');assert.equal((await a.readSheets(a.exportBook(c)))['Товары'].length,29);
 for(const key of ['items','groups','specs','stands','qr','settings','check','excel','release']){
   a.go(key);assert.ok(doc().includes('<main'));assert.ok(!doc().includes('undefined'));
 }
 for(const p of c.products)for(const tab of ['card','images','audio','attr','reviews','related']){
    a.showProduct(p,tab);assert.ok(doc().includes(p.article),tab);
 }
 a.run('c.publicUrl="https://example.ru/stands/";go("qr")');assert.ok(doc().includes('crispEdges'));
 a.run('go("items");picked.add(c.products[0].id);picked.add(c.products[1].id);makeSeries("Серия");');assert.equal(a.run('c.products[0].series'),'Серия');
 a.run('undo()');assert.ok(!a.run('c.products[0].series'));
 a.run('showProduct(c.products[0]);previewSite()');const frame=nodes.frame.children[0];assert.ok(frame.src.startsWith('blob:'));
 const preview=await (await fetch(frame.src)).text();assert.ok(preview.includes('receivePreview'));assert.ok(!preview.includes('src="./app.js'));assert.ok(!preview.includes('href="./styles.css'));
});
(async()=>{for(const [t,f] of tests)try{await f();console.log('PASS',t)}catch(e){console.error('FAIL',t,e.message.slice(0,320),e.stack?.split('\n').filter(a=>a.includes(' at ')).slice(0,4));process.exitCode=1}})();
