// Lightweight test doubles for the browser interfaces used by public/app.js.
// The script under test runs intact, including its initial call to loadCatalog().
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const load = name => JSON.parse(fs.readFileSync('public/data/'+name+'.json','utf8'));
const reviews=load('reviews'), raw=JSON.stringify({...load('catalog'),groups:load('groups'),attributes:load('attributes'),stands:load('stands'),products:load('products').map(p=>({...p,reviews:reviews[p.id]}))});
const source = fs.readFileSync('public/app.js','utf8');
const script = new vm.Script(source, { filename: 'public/app.js' });
function fixture() { return JSON.parse(raw); }

class Element {
  constructor() {
    this.handlers = new Map();
    this.childrenBySelector = new Map();
    this.style = {};
    this.classList = new Set();
    this.classList.remove = this.classList.delete;
    this.classList.contains = this.classList.has;
    this.isConnected = true;
    this.hidden = false;
    this.open = false;
    this.currentTime = 0;
    this.duration = NaN;
    this.paused = true;
    this.innerHTML = '';
    this.textContent = '';
  }
  querySelector(sel) { return this.childrenBySelector.get(sel) || null; }
  querySelectorAll(sel) { const result = this.querySelector(sel); return result ? [result] : []; }
  addEventListener(type, cb, opts) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    const set = this.handlers.get(type);
    const wrap = ev => { if (opts?.once) set.delete(wrap); cb(ev); };
    set.add(wrap);
  }
  emit(type, payload={}) {
    for (const fn of [...this.handlers.get(type) || []]) fn({target:this, ...payload});
  }
  getAttribute(k) { return this[k] ?? null; }
  removeAttribute(k) { delete this[k]; }
  setAttribute(k,v) { this[k] = String(v); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
  replaceChildren() { this.innerHTML = ''; }
  load() {}
  play() { this.paused = false; this.emit('play'); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.emit('pause'); } }
}

async function start(url='', {data=fixture(), fail=false, demo}={}) {
  const document = new Element(), window = new Element();
  document.documentElement = new Element();
  window.__ERA_LOCAL=demo;window.scrollTo = () => {};
  const add = (sel, scope=document) => {
    const node = new Element();
    scope.childrenBySelector.set(sel,node);
    return node;
  };
  const dom = Object.fromEntries(['app','screen','desktop','audio-dock','stand-badge','sheet',
    'sheet-content','story-dialog','story-content','guide-audio'].map(id=>[id,add('#'+id)]));
  for (const s of ['#stand-search','#menu-search-results','#menu-groups']) add(s,dom.sheet);
  add('.logo img');
  const requests = [], timers = [], clipboard = [];
  const location = new URL(url, 'https://example.test/era-qr-stands/');
  const context = vm.createContext({
    document, window, location, URL, URLSearchParams, console,
    navigator: { userAgent:'Android Mobile',clipboard:{ writeText: async t => clipboard.push(t) } },
    fetch: async path => {
      requests.push(path);
      if(fail && requests.length===1) return {ok:false,status:503};
      const k=path.split('/').pop().split('.')[0];
      if(k==='catalog'){const {products,attributes,groups,stands,...cat}=data;return {ok:true,json:async()=>cat}}
      const part=k==='reviews'?Object.fromEntries(data.products.map(p=>[p.id,p.reviews])):data[k];
      return {ok:true,json:async()=>part};
    },
    setTimeout: fn=>timers.push(fn), requestAnimationFrame:()=>1, cancelAnimationFrame:()=>{}
  });
  const read = expression => vm.runInContext(expression, context);
  await script.runInContext(context);
  if (!fail) assert.ok(read('catalog'), 'Failed to initialize app.js');
  const goto = hash => {location.hash=hash;window.emit('hashchange');};
  const search = term => {
    const input=dom.sheet.querySelector('#stand-search');
    input.value=term;
    input.emit('input');
    return dom.sheet.querySelector('#menu-search-results');
  };
  return {read,dom,add,goto,search,timers,clipboard,requests,
    get html(){return dom.screen.innerHTML;},
    get dock(){return dom['audio-dock'].innerHTML;},
    audio:dom['guide-audio']};
}
module.exports={start, fixture, Element};
