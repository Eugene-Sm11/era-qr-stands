// Список взят из исходного пилота и не пересчитывается из новой витрины.
// Потеря query дала бы успешный ответ с ассортиментом малого стенда.
const {test} = require('node:test');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {start} = require('./app-harness.cjs');
const rows = fs.readFileSync('docs/pilot-links.csv','utf8').trim().split(/\r?\n/).slice(1);

test('Старые QR-ссылки сохраняют контекст стенда и выбранного товара', async()=>{
  assert.equal(rows.length,55);
  const links=new Set();
  for(const row of rows){
    const [url,stand,sku,article]=row.split(',');
    const app=await start(url);
    links.add(url);
    assert.equal(app.read('stand'),stand,url);
    assert.equal(app.read('route.view'),sku?'model':'stand',url);
    if(sku){
      assert.equal(app.read('route.item.id'),sku,url);
      assert.equal(app.read('route.item.article'),article,url);
    }
  }
  assert.equal(links.size,rows.length);
});

test('Можно менять порядок параметров и добавлять метки к исходной ссылке',async()=>{
  for(const suffix of ['?sku=B0061430&stand=small','?stand=small&source=qr&sku=B0061430']){
    const app=await start(suffix);
    assert.equal(app.read('route.item.article'),'Б0061430');
  }
  const app=await start('?source=qr&stand=medium');
  assert.equal(app.read('stand'),'medium');
  assert.equal(app.read('available.length'),15);
});
