const {test}=require('node:test');
const assert=require('node:assert/strict');
const {start,fixture}=require('./app-harness.cjs');
const M=require('../editor/build.cjs');
const fs=require('node:fs');
const folder='public/';
const files=new Map(fs.readdirSync(folder,{recursive:true}).filter(x=>fs.statSync(folder+x).isFile()).map(x=>[x,fs.readFileSync(folder+x)]));
const {catalog,assets}=M.readPackage(files);
const published=c=>M.readPackage(M.buildFiles(c,assets)).catalog;
test('Все 52 ссылки по ID из QR открывают правильные карточки',async()=>{
 for(const [stand,s] of Object.entries(catalog.stands))for(const id of s.uniqueProductIds){
  const app=await start(M.qrUrl('https://example.ru/stands/',stand,id));
  assert.equal(app.read('route.item.id'),id);assert.equal(app.read('stand'),stand);
  assert.match(app.dock,/>Аудиогид<\/span>/);assert.doesNotMatch(app.dock,/Послушать о модели/);
 }
});
test('Серия даёт одну карточку и выбор вариантов с отдельными ссылками',async()=>{
 const v=fixture(),[a,b]=v.products;
 a.series=b.series='Серия Р';a.variant='А';b.variant='Б';
 const app=await start('?stand=large',{data:published(v)});assert.equal(app.read('modelsFor("all").length'),27);
 assert.match(app.html,/Вариантов на стенде — 2/);app.goto('#model/'+b.id);
 assert.match(app.html,/Серия Р/);assert.ok(app.html.includes('#model/'+a.id));
 assert.ok(app.html.includes('#model/'+b.id));assert.equal(app.read('route.item.id'),b.id);
});
test('Несколько групп на одной модели и ручная совместимость',async()=>{
 const v=fixture(),[a,b]=v.products;M.setGroups(a,['luminaires','cables']);a.manualRelatedIds=[b.id];
 const app=await start('?stand=large',{data:published(v)});
 for(const group of a.groupIds){app.goto('#stand/'+group);assert.ok(app.html.includes('#model/'+a.id))}
 app.goto('#model/'+a.id);assert.equal(app.read('compatibleSectionData(route.item).items.length'),1);assert.ok(app.html.includes('#model/'+b.id));
});
test('Скрытые характеристики исключены, пользовательское поле видно и экранировано',async()=>{
 const v=fixture(),p=v.products[0];
 v.attributes.find(d=>d.key==='powerW').section='hide';v.attributes.push({key:'newattr',type:'text',section:'main',label:'Особенность',unit:'ед.'});
 p.attributes.newattr='<пример>';const data=published(v);
 assert.equal(data.products[0].attributes.powerW,undefined);
 const app=await start('?stand=large&sku='+p.id,{data});
 assert.match(app.html,/Особенность/);assert.match(app.html,/&lt;пример&gt; ед\./);assert.doesNotMatch(app.html,/<пример>/);
});
test('Создание нового стенда, ручной порядок и архив',async()=>{
 const v=fixture(),[a,b]=v.products;
 v.stands.center={name:'У кассы',uniqueProductIds:[b.id,a.id],uniqueCount:2,manualOrder:true};v.stands.medium.archived=true;
 const data=published(v);const app=await start('?stand=center',{data});assert.equal(app.read('stand'),'center');
 assert.equal(app.read('available[0].id'),b.id);assert.ok(app.html.indexOf('#model/'+b.id)<app.html.indexOf('#model/'+a.id));
 const off=await start('?stand=medium',{data});assert.match(off.html,/больше не обслуживается/);
});
test('Публикация нового товара без отзывов и аудиогида, затем расшифровка',async()=>{
 const v=fixture(),p=M.newItem('Н010101','Новая позиция');p.media.product=v.products[0].media.product;p.status='ready';M.setGroups(p,['luminaires']);M.membership(v.stands.small,p.id,true);v.products.push(p);
 assert.deepEqual(M.validate(v,assets).errors,[]);
 const a=await start('?stand=small&sku='+p.id,{data:published(v)});
 assert.ok(a.dom['audio-dock'].hidden);assert.match(a.html,/Новая позиция/);assert.ok(!a.html.includes(p.id));assert.doesNotMatch(a.html,/undefined|NaN|\[object Object\]/);
 p.media.audio.transcript='Свет для дома';const b=await start('?stand=small&sku='+p.id,{data:published(v)});
 assert.match(b.dock,/Текст аудиогида/);assert.doesNotMatch(b.dock,/data-audio-play/);
});
test('Архив с изменениями даёт ту же витрину, что и полная выгрузка',async()=>{
 const c=M.copy(catalog),p=c.products.find(x=>x.id==='B0061430');
 p.name='Тест упаковки';p.attributes.powerW=55;p.media.package='assets/editor/new_pack.jpg';p.purchase.showPackage=true;
 const local=new Map(assets);local.set(p.media.package,local.get([...assets.keys()].find(p=>p.endsWith('.jpg'))));
 const full=M.buildFiles(c,local),{changed}=M.changeSet(full,M.signature(files)),z=await M.unzip(M.makeZip(changed));
 const after=M.readPackage(new Map([...files,...z]));
 assert.deepEqual(after.catalog,M.readPackage(full).catalog);const app=await start('?stand=small&sku=B0061430',{data:after.catalog});
 assert.match(app.html,/Тест упаковки/);assert.match(app.html,/assets\/editor\/new_pack\.jpg/);assert.match(app.html,/55 Вт/);assert.match(app.html,/GTIN 05063079089760/);
});
test('Нет повреждённых ссылок после нового логотипа и смены имени сайта',async()=>{
 const v=M.copy(catalog);v.commonMedia.logo=v.products[0].media.product;v.project='Стенды';v.copy.heading='Новый заголовок';
 const full=M.buildFiles(v,assets);assert.ok(M.textOf(full.get('index.html')).includes(v.commonMedia.logo));
 const app=await start('?stand=small',{data:M.readPackage(full).catalog});assert.match(app.html,/Новый заголовок/);
});
test('Старая прямая ссылка при смене артикула продолжает работать по ID',async()=>{
 const v=fixture();v.products.find(x=>x.id==='B0061430').article='НОВЫЙ-АРТИКУЛ';
 const app=await start('?stand=small&sku=B0061430',{data:published(v)});assert.match(app.html,/НОВЫЙ-АРТИКУЛ/);
});
test('Загрузка без сети для предварительного просмотра',async()=>{
 const app=await start();app.requests.length=0;
 const data=fixture();const p=data.products[0];
 const preview=await start('?stand=large&sku='+p.id,{demo:{catalog:data,search:'?stand=large&sku='+p.id,urls:Object.fromEntries([...assets.keys()].map(k=>[k,'blob:null/'+k]))}});
 assert.equal(preview.requests.length,0);assert.match(preview.html,/blob:null\/assets/);assert.ok(preview.dock.includes('Аудиогид'));
});

