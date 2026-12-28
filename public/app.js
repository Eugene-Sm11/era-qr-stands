const root = document.querySelector('#app');
const desktop = document.querySelector('#desktop');
const screen = document.querySelector('#screen');
const audioDock = document.querySelector('#audio-dock');
const standBadge = document.querySelector('#stand-badge');
const sheet = document.querySelector('#sheet');
const sheetContent = document.querySelector('#sheet-content');
const storyDialog = document.querySelector('#story-dialog');
const storyContent = document.querySelector('#story-content');
const guideAudio = document.querySelector('#guide-audio');

const demo = window.__ERA_LOCAL;
const query = new URLSearchParams(demo?.search || location.search);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const preview = local && query.get('preview') === '1';
const ua = navigator.userAgent;
const tablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
const phone = !tablet && (/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua) || navigator.userAgentData?.mobile);

const $ = (selector, scope = document) => scope.querySelector(selector);
const SPEEDS = [1, 1.5, 2];
const REVIEW_TOPICS = [
  { id: 'all', label: 'Все' },
  { id: 'light', label: 'Свет' },
  { id: 'installation', label: 'Установка' },
  { id: 'home', label: 'Дома' }
];

let catalog;
let stand;
let available = [];
let route;
let gettingCatalog = false;
let openedBy = null;
let activeStories = [];
let activeStoryIndex = 0;
let storyTrigger = null;
let storyRaf = 0;
let storyMuted = false;
let storyCaptionExpanded = false;

const modelState = {
  id: null,
  light: false,
  construction: null,
  reviewFilter: 'all'
};

const audioState = {
  skuId: null,
  playing: false,
  pausedByVideo: false,
  autoTour: false,
  rate: 1,
  transcriptOpen: false,
  error: false,
  currentTime: 0,
  duration: 0,
  pendingSeekRatio: null,
  autoplayBlocked: false
};

const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const key = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[авсехкмнорту]/g, char => ({
  а: 'a', в: 'b', с: 'c', е: 'e', х: 'x', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', т: 't', у: 'y'
})[char]).replace(/^б(?=\d)/, 'b');

const localAsset = path => typeof path === 'string'
  && /^assets\/(?:[\w.-]+\/)*[\w.-]+$/.test(path)
  && !path.split('/').some(part => part === '..' || part === '.')
  ? (demo ? demo.urls[path] || '' : './' + path) : '';

const mediaUrl = localAsset;

const safeExternalUrl = url => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
};

function track(event, payload = {}) {
  if (preview && query.get('debug') === '1') console.info('[ЭРА]', event, payload);
}

const find = value => available.find(item =>
  [item.id, item.sku, item.skuAsProvided, item.article].some(candidate => candidate && key(candidate) === key(value))
);

const related = item => (item.relatedProductIds || [])
  .map(find)
  .filter(candidate => candidate && candidate.id !== item.id);

// Вкладки и серии решают разные задачи. У артикула может быть несколько вкладок.
const inGroup = (p, id) => id === 'all' || (p.groupIds || [p.group]).includes(id);
function modelsFor(group) {
  const seen = new Set();
  return available.filter(item => {
    if (!inGroup(item, group)) return false;
    if (!item.series) return true;
    if (seen.has(item.series)) return false;
    seen.add(item.series);
    return true;
  });
}
function seriesOf(item) {
  return item.series ? available.filter(p => p.series === item.series) : [];
}
function variantLinks(item) {
  const family = seriesOf(item);
  if (family.length < 2) return '';
  return `<nav class="era-variants" aria-label="Варианты товара">
    <strong>${e(item.series)}</strong><div>${family.map(p => `<a href="#model/${idEnc(p)}" data-open-model="${e(p.id)}" ${p.id === item.id ? 'aria-current="page"' : ''}>${e(p.variant || p.article)}</a>`).join('')}</div>
  </nav>`;
}
const videoReviewCount = item => visibleReviews(item).filter(r => r.kind === 'video').length;

function compatibleSectionData(item) {
  if (!item) return { title: '', subtitle: '', items: [] };
  if (Array.isArray(item.manualRelatedIds)) {
    const linked = item.manualRelatedIds.map(id => available.find(other => other.id === id && id !== item.id)).filter(Boolean);
    return { title: 'Подходящие товары', subtitle: '', items: linked };
  }
  const base = String(attrs(item).base || '').toUpperCase();
  const isE27Lamp = item.kind === 'grow_light' && base.includes('E27');
  const isE27Accessory = item.kind === 'accessory' && base.includes('E27');
  const isLinear = item.kind === 'grow_light' && item.shape === 'linear';
  const isLinearAccessory = item.kind === 'accessory' && !base.includes('E27');

  let matched = [];
  let subtitle = '';
  if (isE27Lamp) {
    matched = available.filter(c => c.id !== item.id && c.kind === 'accessory' && String(attrs(c).base || '').toUpperCase().includes('E27'));
    subtitle = 'Патроны и подвесы с цоколем E27 на этом стенде';
  } else if (isLinear) {
    matched = available.filter(c => c.id !== item.id && c.kind === 'accessory' && !String(attrs(c).base || '').toUpperCase().includes('E27'));
    subtitle = 'Кабели и крепления для линейных светильников на этом стенде';
  } else if (isE27Accessory) {
    matched = available.filter(c => c.id !== item.id && c.kind === 'grow_light' && String(attrs(c).base || '').toUpperCase().includes('E27'));
    subtitle = 'Лампы с цоколем E27 на этом стенде';
  } else if (isLinearAccessory) {
    matched = available.filter(c => c.id !== item.id && c.kind === 'grow_light' && c.shape === 'linear');
    subtitle = 'Линейные светильники Т5 на этом стенде';
  }

  return {
    title: 'Подходящие товары',
    subtitle,
    items: matched.slice(0, 6)
  };
}

const idEnc = item => encodeURIComponent(item.id);
const displayName = item => e(item.name || item.sku || item.skuAsProvided || item.id);
const shortName = item => e(item.shortName || item.name || item.sku || item.id);
const skuCode = item => e(item.sku || item.skuAsProvided || item.article || '');
const attrs = item => item.attributes || {};
const unit = (v, label) => v == null || v === '' ? '' : `${e(v)} ${label}`;
const fmtNum = n => Number(n).toLocaleString('ru-RU');
const fmtTime = sec => {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};
const fmtRate = rate => rate === 1 ? '1×' : `${String(rate).replace('.', ',')}×`;
const years = value => {
  if (value == null) return '';
  const lastTwo = value % 100;
  const last = value % 10;
  return unit(value, lastTwo >= 11 && lastTwo <= 14 ? 'лет' : last === 1 ? 'год' : last >= 2 && last <= 4 ? 'года' : 'лет');
};

const soundSvg = muted => muted
  ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
  : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';

function shapeSvg(shape) {
  const shapes = {
    bulb: '<path d="M22 38c-5-4-7-10-5-17a15 15 0 0 1 30 0c2 7 0 13-5 17l-2 6H24l-2-6Z" fill="#e9f2dc"/><path d="M25 48h14M27 53h10"/><path d="M32 15v8M26 19l3 4M38 19l-3 4" stroke="#6d9c32"/>',
    fold: '<rect x="27" y="10" width="10" height="10" rx="2" fill="#e9f2dc"/><path d="M27 24L10 38l5 5 15-13M37 24l17 14-5 5-15-13M32 25v24" stroke-linecap="round"/>',
    linear: '<rect x="8" y="26" width="48" height="10" rx="5" fill="#e9f2dc"/><path d="M16 42l-2 5M32 42v6M48 42l2 5" stroke="#6d9c32" stroke-linecap="round"/>',
    kit: '<rect x="10" y="15" width="44" height="6" rx="3" fill="#e9f2dc"/><rect x="10" y="25" width="44" height="6" rx="3" fill="#e9f2dc"/><rect x="10" y="35" width="44" height="6" rx="3" fill="#e9f2dc"/><circle cx="48" cy="50" r="6" fill="#c9e94b"/><path d="M48 47v3l2 1"/>',
    clip: '<path d="M24 52h16l-3-9H27l-3 9Z" fill="#e9f2dc"/><path d="M32 43c0-10-12-16-14-24M32 43c0-10 12-16 14-24" stroke-linecap="round"/><rect x="10" y="12" width="14" height="6" rx="3" fill="#c9e94b"/><rect x="40" y="12" width="14" height="6" rx="3" fill="#c9e94b"/>',
    strip: '<circle cx="32" cy="32" r="18" fill="#e9f2dc"/><circle cx="32" cy="32" r="8" fill="#fff"/><path d="M32 14v4M50 32h-4M32 50v-4M14 32h4" stroke="#6d9c32" stroke-width="2.5"/>',
    flood: '<rect x="14" y="16" width="36" height="24" rx="4" fill="#e9f2dc"/><path d="M18 40l-4 10h36l-4-10"/><circle cx="24" cy="28" r="2" fill="#6d9c32"/><circle cx="32" cy="28" r="2" fill="#6d9c32"/><circle cx="40" cy="28" r="2" fill="#6d9c32"/>',
    acc: '<path d="M32 10v24" stroke-linecap="round"/><rect x="24" y="34" width="16" height="16" rx="4" fill="#e9f2dc"/><circle cx="32" cy="22" r="4" fill="#c9e94b"/>'
  };
  return `<svg class="shape-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${shapes[shape] || shapes.bulb}</svg>`;
}

function imgTag(path, alt, { className = '', loading = 'lazy', shape = 'bulb', fallbackLabel = '', behind = false } = {}) {
  const src = mediaUrl(path);
  const fallback = `<div class="hero-fallback">${shapeSvg(shape)}${fallbackLabel ? `<span>${e(fallbackLabel)}</span>` : ''}</div>`;
  if (!src) return fallback;
  const img = `<img class="${className}" src="${e(src)}" alt="${e(alt)}" loading="${loading}" decoding="async" data-photo data-shape="${e(shape)}" data-fallback-label="${e(fallbackLabel)}">`;
  return behind ? `${fallback}${img}` : img;
}

function handleImgError(img) {
  if (img.classList.contains('light-layer')) return;
  const parent = img.parentElement;
  img.remove();
  if (!parent || parent.querySelector('.hero-fallback')) return;
  const box = document.createElement('div');
  box.className = 'hero-fallback';
  const shape = img.dataset.shape || 'bulb';
  const label = img.dataset.fallbackLabel || '';
  box.innerHTML = `${shapeSvg(shape)}${label ? `<span>${e(label)}</span>` : ''}`;
  parent.append(box);
}

/* ==================== AUDIO GUIDE ENGINE ==================== */
function audioSrcFor(item) {
  return localAsset(item?.media?.audio?.src);
}

function pauseAllVideos(except = null) {
  screen.querySelectorAll('video').forEach(video => {
    if (video !== except && !video.paused) video.pause();
  });
}

function resetAudioPlayback(keepTour = true) {
  guideAudio.pause();
  guideAudio.removeAttribute('src');
  guideAudio.preload = 'none';
  guideAudio.load();
  audioState.skuId = null;
  audioState.playing = false;
  audioState.pausedByVideo = false;
  audioState.error = false;
  audioState.autoplayBlocked = false;
  audioState.currentTime = 0;
  audioState.duration = 0;
  audioState.pendingSeekRatio = null;
  audioState.transcriptOpen = false;
  if (!keepTour) audioState.autoTour = false;
}

function selectAudioSource(item, src) {
  if (audioState.skuId === item.id && guideAudio.getAttribute('src') === src) return false;
  // Позиция и отложенная перемотка относятся только к выбранной записи.
  audioState.skuId = item.id;
  audioState.currentTime = 0;
  audioState.duration = 0;
  audioState.pendingSeekRatio = null;
  audioState.error = false;
  guideAudio.src = src;
  return true;
}

function startAudioForItem(item, { fromAutoTour = false } = {}) {
  const src = audioSrcFor(item);
  if (!src) return;
  pauseAllVideos();
  audioState.pausedByVideo = false;
  audioState.error = false;
  audioState.autoplayBlocked = false;
  selectAudioSource(item, src);
  guideAudio.playbackRate = audioState.rate;
  const promise = guideAudio.play();
  if (promise && typeof promise.catch === 'function') {
    promise.catch(error => {
      // Пауза при открытии видео и смена карточки могут прервать ещё не завершившийся play().
      if (error?.name === 'AbortError' || audioState.skuId !== item.id || audioState.pausedByVideo) return;
      audioState.playing = false;
      if (fromAutoTour) audioState.autoplayBlocked = true;
      else audioState.error = true;
      renderAudioDock();
    });
  }
  track('audio_play', { sku: item.id, rate: audioState.rate, autoTour: fromAutoTour });
}

function activeAudioItem() {
  if (route?.view === 'model' && route.item) return route.item;
  if (audioState.skuId) return find(audioState.skuId) || null;
  return null;
}

function toggleAudioPlay() {
  const item = activeAudioItem();
  if (!item) return;
  if (!guideAudio.paused && audioState.skuId === item.id) {
    audioState.pausedByVideo = false;
    guideAudio.pause();
    track('audio_pause', { sku: item.id, reason: 'user' });
    return;
  }
  startAudioForItem(item, { fromAutoTour: false });
}

function cycleAudioSpeed() {
  const idx = SPEEDS.indexOf(audioState.rate);
  audioState.rate = SPEEDS[(idx + 1) % SPEEDS.length];
  guideAudio.playbackRate = audioState.rate;
  track('audio_speed', { rate: audioState.rate });
  renderAudioDock();
}

function toggleAutoTour() {
  audioState.autoTour = !audioState.autoTour;
  track('audio_tour_toggle', { enabled: audioState.autoTour });
  const item = activeAudioItem();
  if (audioState.autoTour && item && guideAudio.paused) {
    startAudioForItem(item, { fromAutoTour: false });
  } else {
    renderAudioDock();
  }
}

function audioDuration(item = activeAudioItem()) {
  return audioState.duration || item?.media?.audio?.durationSec || 0;
}

function audioProgressPercent(duration) {
  const ratio = audioState.pendingSeekRatio ?? (duration > 0 ? audioState.currentTime / duration : 0);
  return Math.max(0, Math.min(1, ratio)) * 100;
}

function seekAudioToRatio(ratio) {
  const item = activeAudioItem();
  const src = audioSrcFor(item);
  if (!src || !Number.isFinite(ratio)) return;
  const clamped = Math.max(0, Math.min(1, ratio));
  const needsLoad = selectAudioSource(item, src);
  audioState.currentTime = clamped * audioDuration(item);
  if (audioState.duration > 0) {
    guideAudio.currentTime = audioState.currentTime;
  } else {
    // Пока загружается файл, запоминаем только последнее положение ползунка.
    audioState.pendingSeekRatio = clamped;
    if (needsLoad) {
      guideAudio.preload = 'metadata';
      guideAudio.load();
    }
  }
  updateAudioProgressDom();
}

function updateAudioProgressDom() {
  const fill = $('[data-audio-fill]', audioDock);
  const sub = $('[data-audio-sub]', audioDock);
  const totalDur = audioDuration();
  // Шкала и экранный диктор получают одну позицию даже до загрузки метаданных.
  const pct = audioProgressPercent(totalDur);
  if (fill) fill.style.width = `${pct}%`;
  $('[data-audio-seek]', audioDock)?.setAttribute('aria-valuenow', String(Math.round(pct)));
  if (sub && !audioState.error && !audioState.pausedByVideo && !audioState.autoplayBlocked) {
    sub.textContent = totalDur > 0
      ? `${fmtTime(audioState.currentTime)} / ${fmtTime(totalDur)} · ${fmtRate(audioState.rate)}`
      : (audioState.playing ? fmtTime(audioState.currentTime) : 'Аудиогид по модели · по нажатию');
  }
}

function renderAudioDock() {
  if (!catalog || !available.length) {
    audioDock.hidden = true;
    audioDock.replaceChildren();
    return;
  }
  const onStandView = route?.view !== 'model';
  const item = activeAudioItem();

  // Hide audio bar on stand screen unless audio is actively playing
  if (onStandView && (!item || (!audioState.playing && !audioState.pausedByVideo))) {
    audioDock.hidden = true;
    audioDock.replaceChildren();
    return;
  }

  if (!item) {
    audioDock.hidden = true;
    audioDock.replaceChildren();
    return;
  }

  audioDock.hidden = false;
  const audio = item.media?.audio || {};
  const hasAudioFile = Boolean(audioSrcFor(item));
  if (!hasAudioFile && !audio.transcript?.trim()) {
    audioDock.hidden = true;
    audioDock.replaceChildren();
    return;
  }
  const totalDur = audioDuration(item);
  const pct = audioProgressPercent(totalDur);

  let titleText = onStandView ? shortName(item) : 'Аудиогид';
  let subText = totalDur > 0
    ? `${audioState.currentTime > 0 ? `${fmtTime(audioState.currentTime)} / ` : ''}${fmtTime(totalDur)} · ${fmtRate(audioState.rate)}`
    : 'Нажмите ▶ или →А для текста';

  if (!hasAudioFile) {
    titleText = 'Текст аудиогида';
    subText = 'Нажмите, чтобы прочитать';
  } else if (audioState.error) {
    titleText = 'Аудио не загрузилось';
    subText = 'Можно прочитать расшифровку по кнопке →А';
  } else if (audioState.pausedByVideo) {
    titleText = 'Аудиогид на паузе';
    subText = 'Идёт видео · нажмите ▶, чтобы продолжить';
  } else if (audioState.autoplayBlocked) {
    titleText = 'Нажмите ▶, чтобы продолжить';
    subText = 'Браузер ждёт нажатия для запуска звука';
  } else if (audioState.playing) {
    titleText = onStandView ? `Играет: ${shortName(item)}` : 'Играет аудиогид · можно листать';
  }

  audioDock.innerHTML = `
    <div class="audio-row">
      ${hasAudioFile ? `
        <button type="button" class="audio-play" data-audio-play aria-label="${audioState.playing ? 'Приостановить аудиогид' : 'Включить аудиогид'}" aria-pressed="${audioState.playing}">
          <span aria-hidden="true">${audioState.playing ? '❚❚' : '▶'}</span>
        </button>
      ` : ''}
      <button type="button" class="audio-info" ${hasAudioFile ? 'data-audio-play' : 'data-transcript'}>
        <span class="audio-title">${titleText}</span>
        <span class="audio-sub" data-audio-sub>${subText}</span>
      </button>
      <div class="audio-controls">
        ${hasAudioFile ? `
          <button type="button" class="tg-btn" data-audio-speed aria-label="Скорость воспроизведения ${fmtRate(audioState.rate)}" aria-pressed="${audioState.rate !== 1}">
            ${fmtRate(audioState.rate)}
          </button>
        ` : ''}
        ${audio.transcript ? `
          <button type="button" class="tg-btn" data-transcript aria-label="Расшифровка аудиогида" aria-expanded="${audioState.transcriptOpen}" title="Расшифровка">
            <span aria-hidden="true">→А</span>
          </button>
        ` : ''}
      </div>
    </div>
    ${hasAudioFile ? `
      <div class="audio-meta-bar">
        <span>Звук по нажатию</span>
        <button type="button" class="tour-toggle" data-auto-tour aria-pressed="${audioState.autoTour}">
          <span aria-hidden="true">🎧</span>
          <span>Аудиогид дальше: ${audioState.autoTour ? 'вкл' : 'выкл'}</span>
        </button>
      </div>
      <div class="audio-progress is-seekable ${audioState.playing ? 'is-active' : ''}" data-audio-seek role="slider" aria-label="Перемотка аудиогида" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" tabindex="0">
        <div class="audio-progress-track"><div class="audio-progress-fill" data-audio-fill style="width:${pct}%"></div></div>
      </div>
    ` : ''}
    ${audioState.transcriptOpen && audio.transcript ? `
      <div class="audio-transcript" role="region" aria-label="Расшифровка аудиогида">
        <p>${e(audio.transcript)}</p>
        ${audio.reviewNote ? `<p class="audio-note">${e(audio.reviewNote)}</p>` : ''}
      </div>
    ` : ''}
  `;
}

function syncAudioTime() {
  if (!audioState.skuId) return;
  if (Number.isFinite(guideAudio.duration) && guideAudio.duration > 0) {
    audioState.duration = guideAudio.duration;
  }
  if (audioState.pendingSeekRatio !== null) {
    if (!audioState.duration) return;
    // Реальная длина файла может отличаться от округлённой длительности в каталоге.
    guideAudio.currentTime = audioState.pendingSeekRatio * audioState.duration;
    audioState.pendingSeekRatio = null;
  }
  audioState.currentTime = guideAudio.currentTime || 0;
  updateAudioProgressDom();
}

guideAudio.addEventListener('loadedmetadata', () => {
  guideAudio.playbackRate = audioState.rate;
  syncAudioTime();
});
guideAudio.addEventListener('timeupdate', syncAudioTime);
guideAudio.addEventListener('play', () => {
  audioState.playing = true;
  audioState.error = false;
  audioState.pausedByVideo = false;
  audioState.autoplayBlocked = false;
  guideAudio.playbackRate = audioState.rate;
  renderAudioDock();
});
guideAudio.addEventListener('pause', () => {
  audioState.playing = false;
  renderAudioDock();
});
guideAudio.addEventListener('ended', () => {
  audioState.playing = false;
  audioState.currentTime = 0;
  renderAudioDock();
});
guideAudio.addEventListener('error', () => {
  if (!guideAudio.getAttribute('src')) return;
  audioState.playing = false;
  audioState.pendingSeekRatio = null;
  audioState.error = true;
  renderAudioDock();
});

/* ==================== VIDEO & TEXT REVIEWS ==================== */
function topicsForItem(item) {
  if (item?.kind === 'accessory') {
    return REVIEW_TOPICS.filter(t => t.id !== 'light');
  }
  return REVIEW_TOPICS;
}

function visibleReviews(item) {
  // Счётчик, лента стенда и карточки должны учитывать один и тот же набор отзывов.
  if (item?.reviewsStatus === 'none' || !Array.isArray(item?.reviews)) return [];
  return item.reviews.filter(review => {
    if (!review || review.isSlot) return false;
    if (review.kind === 'video') return Boolean(mediaUrl(review.src));
    return [review.title, review.quote, review.note].some(value => typeof value === 'string' && value.trim());
  });
}

function buildStandVideos(groupId = 'all') {
  const pool = groupId === 'all' ? available : available.filter(i => inGroup(i, groupId));
  const real = pool.flatMap(item =>
    visibleReviews(item)
      .filter(r => r.kind === 'video')
      .map(r => ({ ...r, modelId: item.id, modelLabel: item.shortName || item.name }))
  );
  return real.slice(0, 10);
}

function buildSiblingVideos(item) {
  const siblings = available.filter(c => c.id !== item.id && (item.groupIds || [item.group]).some(id => inGroup(c, id)));
  const real = siblings.flatMap(s =>
    visibleReviews(s)
      .filter(r => r.kind === 'video')
      .map(r => ({ ...r, modelId: s.id, modelLabel: s.shortName || s.name, fromSibling: true }))
  );
  return real.slice(0, 6);
}

function buildModelReviewsData(item) {
  const real = visibleReviews(item).map(r => ({ ...r, modelId: item.id, modelLabel: item.shortName || item.name }));
  return {
    videos: real.filter(r => r.kind === 'video'),
    texts: real.filter(r => r.kind !== 'video')
  };
}

function renderVideoTile(story, index, scope, compact = false) {
  const poster = mediaUrl(story.poster);
  const topTag = story.fromSibling ? 'Похожая модель' : 'Видеоотзыв';
  return `<button type="button" class="story-tile ${compact ? 'is-compact' : ''}" data-open-story="${index}" data-story-scope="${scope}" aria-label="Смотреть видеоотзыв: ${e(story.title || 'Видеоотзыв покупателя')}">
    <span class="story-tile-inner">
      ${poster ? `<img class="story-tile-poster" src="${e(poster)}" alt="" loading="lazy">` : ''}
      <span class="story-tile-top">
        <span class="story-pill">${e(topTag)}</span>
      </span>
      <span class="story-tile-play" aria-hidden="true">▶</span>
      <span class="story-tile-bottom">
        <span class="story-tile-title">${e(story.title || 'Видеоотзыв владельца')}</span>
        <span class="story-tile-meta">${e((scope === 'stand' || story.fromSibling) && story.modelLabel ? story.modelLabel : (fmtReviewDate(story.date) || 'Личный опыт'))}</span>
      </span>
    </span>
  </button>`;
}

function fmtReviewDate(iso) {
  if (!iso) return '';
  const parts = String(iso).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(iso);
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const m = months[parts[1] - 1];
  return m ? `${parts[2]} ${m} ${parts[0]}` : String(iso);
}

function renderStars(rating) {
  const n = Number(rating);
  if (!Number.isFinite(n) || n <= 0) return '';
  const full = Math.max(1, Math.min(5, Math.round(n)));
  return `<span class="review-stars" aria-label="Оценка ${full} из 5">${'★'.repeat(full)}${'☆'.repeat(5 - full)}</span>`;
}

function authorInitials(name) {
  const clean = String(name || '').trim();
  if (!clean) return 'О';
  const parts = clean.split(/\s+/).filter(Boolean);
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

function renderTextReviewCard(rev) {
  const dateStr = fmtReviewDate(rev.date);
  const starsHtml = renderStars(rev.rating);
  const authorName = rev.author ? rev.author : 'Покупатель';
  return `<article class="text-review-card ${rev.isSlot ? 'is-slot' : ''}">
    <div class="text-review-head">
      <div class="review-author">
        <span class="review-avatar ${rev.author ? '' : 'is-anon'}" aria-hidden="true">${e(rev.author ? authorInitials(rev.author) : '👤')}</span>
        <div class="review-author-info">
          <span class="review-author-name">${e(authorName)}</span>
          ${dateStr ? `<time class="text-review-date" datetime="${e(rev.date)}">${e(dateStr)}</time>` : ''}
        </div>
      </div>
      ${starsHtml ? `<div class="review-head-right">${starsHtml}</div>` : ''}
    </div>
    ${rev.title ? `<h3 class="text-review-title">${e(rev.title)}</h3>` : ''}
    ${rev.quote ? `<p class="text-review-quote">${e(rev.quote)}</p>` : `
      <p class="text-review-note">${e(rev.note || '')}</p>
    `}
  </article>`;
}

function renderStandVideoStrip(groupId) {
  const videos = buildStandVideos(groupId);
  if (!videos.length) return '';
  return `<section class="section-block" aria-labelledby="stand-videos-title">
    <div>
      <span class="eyebrow">Личный опыт покупателей</span>
      <h2 id="stand-videos-title">Видеоотзывы по моделям стенда</h2>
    </div>
    <div class="reviews-rail">${videos.map((v, i) => renderVideoTile(v, i, 'stand', false)).join('')}</div>
  </section>`;
}

function renderModelReviews(item) {
  const { videos, texts } = buildModelReviewsData(item);
  // Для модели без отзывов оставляем только явно подписанные ролики похожих товаров.
  if (!videos.length && !texts.length) {
    const siblingVideos = buildSiblingVideos(item);
    return `<section class="section-block" aria-labelledby="model-reviews-title">
      <div>
        <span class="eyebrow">Личный опыт покупателей</span>
        <h2 id="model-reviews-title">Отзывы владельцев</h2>
      </div>
      <div class="empty-reviews-card">
        <h3>По этой модели отзывы ещё собираются</h3>
        <p>${audioSrcFor(item) ? 'Вы можете послушать короткий аудиогид сверху или посмотреть фото и характеристики.' : 'Посмотрите фотографии и характеристики товара.'}${siblingVideos.length ? ' А ниже — видео от покупателей по похожим моделям ЭРА:' : ''}</p>
      </div>
      ${siblingVideos.length ? `
        <div class="reviews-rail">${siblingVideos.map((v, i) => renderVideoTile(v, i, 'sibling', false)).join('')}</div>
      ` : ''}
    </section>`;
  }

  return `<section class="section-block" aria-labelledby="model-reviews-title">
    <div>
      <span class="eyebrow">Личный опыт покупателей</span>
      <h2 id="model-reviews-title">Видео и отзывы владельцев</h2>
    </div>
    ${videos.length ? `
      <div class="reviews-rail">${videos.map((v, i) => renderVideoTile(v, i, 'model', false)).join('')}</div>
    ` : ''}
    ${texts.length ? `
      <div class="text-reviews-list">${texts.map(renderTextReviewCard).join('')}</div>
    ` : ''}
  </section>`;
}

function stopStoryProgress() {
  if (storyRaf) {
    cancelAnimationFrame(storyRaf);
    storyRaf = 0;
  }
}

function closeStory(restore = false) {
  stopStoryProgress();
  storyContent.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
  if (storyDialog.open && storyDialog.close) storyDialog.close();
  else storyDialog.removeAttribute('open');
  document.documentElement.classList.remove('has-sheet');
  storyContent.replaceChildren();
  if (audioState.pausedByVideo) {
    // Убираем «Идёт видео». Аудиогид остаётся на паузе до нажатия пользователя.
    audioState.pausedByVideo = false;
    renderAudioDock();
  }
  const prev = storyTrigger;
  storyTrigger = null;
  if (restore && prev?.isConnected) prev.focus({ preventScroll: true });
}

function bindStoryVideo() {
  stopStoryProgress();
  const video = $('video.story-video', storyContent);
  const activeFill = $('.story-bar.active .story-bar-fill', storyContent);
  const pauseBadge = $('[data-story-paused]', storyContent);
  const muteBtn = $('[data-story-mute]', storyContent);
  if (!video) return;

  video.muted = storyMuted;
  const syncMuteIcon = () => {
    if (!muteBtn) return;
    muteBtn.innerHTML = soundSvg(video.muted);
    muteBtn.setAttribute('aria-label', video.muted ? 'Включить звук' : 'Выключить звук');
  };
  syncMuteIcon();

  const tick = () => {
    if (!video.isConnected || !storyDialog.open) return stopStoryProgress();
    if (activeFill && Number.isFinite(video.duration) && video.duration > 0) {
      const pct = Math.max(0, Math.min(100, (video.currentTime / video.duration) * 100));
      activeFill.style.width = `${pct}%`;
    }
    storyRaf = requestAnimationFrame(tick);
  };

  video.addEventListener('play', () => {
    if (pauseBadge) pauseBadge.hidden = true;
    stopStoryProgress();
    storyRaf = requestAnimationFrame(tick);
  });
  video.addEventListener('pause', () => {
    if (pauseBadge && !video.ended) pauseBadge.hidden = false;
    stopStoryProgress();
  });
  video.addEventListener('ended', () => {
    stopStoryProgress();
    if (activeFill) activeFill.style.width = '100%';
    if (activeStoryIndex < activeStories.length - 1) {
      activeStoryIndex += 1;
      storyCaptionExpanded = false;
      renderStoryViewer();
    } else {
      closeStory(true);
    }
  });

  const playAttempt = video.play();
  if (playAttempt && typeof playAttempt.catch === 'function') {
    playAttempt.catch(error => {
      // Повторный запуск без звука допустим только для открытого ролика.
      if (error?.name === 'AbortError' || !video.isConnected || !storyDialog.open) return;
      video.muted = true;
      storyMuted = true;
      syncMuteIcon();
      video.play().catch(() => {});
    });
  }
}

function renderStoryViewer() {
  stopStoryProgress();
  const story = activeStories[activeStoryIndex];
  if (!story) return closeStory(true);
  const videoSrc = mediaUrl(story.src);
  const posterSrc = mediaUrl(story.poster);
  const targetModel = story.modelId ? find(story.modelId) : null;
  const showModelJump = targetModel && (route?.view !== 'model' || story.fromSibling);
  const hasVideo = story.kind === 'video' && Boolean(videoSrc);
  const longQuote = Boolean(story.quote && story.quote.length > 115);

  if (hasVideo && !guideAudio.paused) {
    audioState.pausedByVideo = true;
    guideAudio.pause();
  }

  storyContent.innerHTML = `
    ${hasVideo ? `
      <video class="story-video" playsinline preload="auto" ${posterSrc ? `poster="${e(posterSrc)}"` : ''} src="${e(videoSrc)}"></video>
      <div class="story-scrim-top" aria-hidden="true"></div>
      <div class="story-scrim-bottom" aria-hidden="true"></div>
    ` : ''}

    <div class="story-tap-zones">
      <button type="button" class="story-zone prev" data-story-prev aria-label="Предыдущий видеоотзыв"></button>
      <button type="button" class="story-zone center" data-story-toggle aria-label="Пауза или воспроизведение"></button>
      <button type="button" class="story-zone next" data-story-next aria-label="Следующий видеоотзыв"></button>
    </div>

    <span class="story-paused-icon" data-story-paused hidden aria-hidden="true">❚❚</span>

    <div class="story-overlay-top">
      <div class="story-bars" aria-hidden="true">
        ${activeStories.map((_, i) => `
          <div class="story-bar ${i < activeStoryIndex ? 'done' : i === activeStoryIndex ? 'active' : ''}">
            <div class="story-bar-fill" style="width:${i < activeStoryIndex ? 100 : 0}%"></div>
          </div>
        `).join('')}
      </div>
      <div class="story-head">
        <div class="story-head-meta">
          <span class="story-head-tag">${e(story.fromSibling ? 'Похожая модель · Личный опыт' : [story.author || 'Покупатель', fmtReviewDate(story.date)].filter(Boolean).join(' · '))}</span>
          <span class="story-head-sub">${e([story.modelLabel, story.rating ? '★'.repeat(Math.round(story.rating)) : ''].filter(Boolean).join(' · '))}</span>
        </div>
        <div class="story-head-actions">
          ${hasVideo ? `<button type="button" class="story-icon-btn" data-story-mute aria-label="Звук">${soundSvg(storyMuted)}</button>` : ''}
          <button type="button" class="story-icon-btn" data-story-close aria-label="Закрыть видеоотзыв">×</button>
        </div>
      </div>
    </div>

    ${!hasVideo ? `
      <div class="story-stage">
        ${story.quote ? `
          <span class="story-quote-mark" aria-hidden="true">“</span>
          <p class="story-quote-text">${e(story.quote)}</p>
          ${story.date || story.rating ? `<span class="story-source-pill">${e(fmtReviewDate(story.date))}${story.rating ? `${story.date ? ' · ' : ''}${'★'.repeat(Math.round(story.rating))}` : ''}</span>` : ''}
        ` : `
          <span class="story-quote-mark" aria-hidden="true">▶</span>
          <h3>${e(story.title || 'Отзыв владельца')}</h3>
          <p class="story-slot-note">${e(story.note || 'Отзыв владельца.')}</p>
        `}
      </div>
    ` : ''}

    <div class="story-overlay-bottom">
      ${hasVideo && story.quote ? `
        <div class="story-glass-card ${storyCaptionExpanded ? 'is-expanded' : ''}">
          <p class="story-glass-text">${e(story.quote)}</p>
          ${longQuote ? `
            <div class="story-glass-foot">
              <button type="button" class="story-more-btn" data-caption-expand>${storyCaptionExpanded ? 'Свернуть' : 'Читать полностью'}</button>
            </div>
          ` : ''}
        </div>
      ` : ''}
      ${showModelJump ? `
        <a class="button primary story-jump-btn" href="#model/${idEnc(targetModel)}" data-story-jump="${e(targetModel.id)}">Перейти к модели →</a>
      ` : ''}
    </div>
  `;

  if (hasVideo) bindStoryVideo();
}

function openStory(scope, index, trigger) {
  if (scope === 'stand') activeStories = buildStandVideos(route?.group || 'all');
  else if (scope === 'sibling') activeStories = buildSiblingVideos(route.item);
  else activeStories = buildModelReviewsData(route.item).videos;
  if (!activeStories.length) return;
  activeStoryIndex = Math.max(0, Math.min(index, activeStories.length - 1));
  storyCaptionExpanded = false;
  storyTrigger = trigger;
  renderStoryViewer();
  document.documentElement.classList.add('has-sheet');
  if (storyDialog.showModal) storyDialog.showModal();
  else storyDialog.setAttribute('open', '');
  $('[data-story-close]', storyDialog)?.focus();
  track('story_open', { scope, index: activeStoryIndex });
}

/* ==================== SCREENS ==================== */
function lightTone(item) {
  const a = attrs(item);
  const spec = String(a.spectrum || '').toLowerCase();
  if (spec.includes('красно-син') || spec.includes('биколор') || (a.colorTemperatureK != null && a.colorTemperatureK <= 1500)) {
    return 'tone-bicolor';
  }
  if (a.colorTemperatureK != null && a.colorTemperatureK >= 4500) return 'tone-day';
  if (a.colorTemperatureK != null && a.colorTemperatureK <= 3800) return 'tone-warm';
  return 'tone-cream';
}

function cardSpecBadges(item, max = 2) {
  const a = attrs(item);
  const list = [];
  if (a.powerW != null) list.push({ text: `${fmtNum(a.powerW)} Вт`, strong: true });
  if (a.spectrum) {
    const isBi = String(a.spectrum).toLowerCase().includes('красно-син');
    list.push({ text: isBi ? 'Биколор' : 'Полный', dot: isBi ? 'bicolor' : 'full' });
  }
  if (a.colorTemperatureK != null && !String(a.spectrum || '').toLowerCase().includes('красно-син')) {
    list.push({ text: `${fmtNum(a.colorTemperatureK)} К` });
  }
  if (item.kind === 'accessory') {
    if (a.cableLengthM != null) list.push({ text: `${fmtNum(a.cableLengthM)} м`, strong: true });
    if (a.base) list.push({ text: a.base });
    if (a.timer) list.push({ text: 'Таймер' });
    if (a.ratedLoadW != null) list.push({ text: `до ${fmtNum(a.ratedLoadW)} Вт` });
    if (!list.length && a.mounting) list.push({ text: a.mounting.split(',')[0] });
  } else {
    if (a.base) list.push({ text: a.base });
    if (a.lengthM != null) list.push({ text: `${fmtNum(a.lengthM)} м` });
    if (a.ip && String(a.ip).includes('65')) list.push({ text: a.ip });
  }
  return list.slice(0, max);
}

function standScreen() {
  if (!available.length) {
    return `<section class="page"><h1>Модели готовятся</h1><p class="lead">Для этого стенда пока нет опубликованных карточек.</p></section>`;
  }
  const groups = (catalog.groups || [{ id: 'all', label: 'Весь стенд', note: null }]).filter(g =>
    g.id === 'all' || available.some(item => inGroup(item, g.id))
  );
  const currentGroup = groups.find(g => g.id === route.group) || groups[0];
  const filtered = modelsFor(currentGroup.id);

  return `<section class="page">
    <div>
      <span class="eyebrow">${e(catalog.copy?.tag || 'Помощник у стенда ЭРА')}</span>
      <h1>${e(catalog.copy?.heading || 'Что есть на этом стенде')}</h1>
      <p class="lead">${e(catalog.copy?.lead || 'Выберите модель — внутри фото, аудиогид и отзывы покупателей.')}</p>
    </div>

    ${groups.length > 1 ? `
      <nav class="pill-row" aria-label="Категории товаров">
        ${groups.map(g => {
          const count = modelsFor(g.id).length;
          return `<a class="pill" href="#stand/${e(g.id)}" ${g.id === currentGroup.id ? 'aria-current="true"' : ''}>
            <span>${e(g.label)}</span><span class="pill-count">${count}</span>
          </a>`;
        }).join('')}
      </nav>
    ` : ''}

    <div class="stand-grid">
      ${filtered.map(item => {
        const coverSrc = localAsset(item.media?.cover);
        const cardImg = coverSrc ? item.media.cover : item.media?.product;
        const badges = cardSpecBadges(item, 2);
        const vCount = videoReviewCount(item);
        const options = seriesOf(item).length;
        return `
        <a class="sku-card" href="#model/${idEnc(item)}" data-open-model="${e(item.id)}">
          <div class="sku-thumb">
            ${imgTag(cardImg, item.name || item.sku, { className: `sku-main-img${coverSrc ? ' is-cover' : ''}`, loading: 'lazy', shape: item.shape, behind: true })}
            ${badges.length ? `
              <div class="card-specs-overlay" aria-hidden="true">
                ${badges.map(b => `<span class="spec-tag ${b.strong ? 'is-strong' : ''}">${b.dot ? `<i class="spec-dot ${b.dot}"></i>` : ''}${e(b.text)}</span>`).join('')}
              </div>
            ` : ''}
            ${vCount ? `<span class="badge-video" aria-label="Есть видеоотзывы (${vCount})"><span aria-hidden="true">▶</span> Видео</span>` : ''}
            ${audioSrcFor(item) ? '<span class="badge-audio" aria-label="Есть аудиогид">🎧</span>' : ''}
          </div>
          <div class="sku-body">
            <div>
              <div class="sku-name">${shortName(item)}</div>${options > 1 ? `<div class="era-count">Вариантов на стенде — ${options}</div>` : ''}
              <div class="sku-meta">${e((item.chips || []).slice(0, 2).join(' · '))}</div>
            </div>
            ${item.article ? `<div class="sku-art">${e(item.article)}</div>` : ''}
          </div>
        </a>
      `;
      }).join('')}
    </div>

    ${renderStandVideoStrip(currentGroup.id)}
  </section>`;
}

function renderSpecsRows(pairs) {
  const valid = pairs.filter(([, value]) => value !== '' && value != null);
  if (!valid.length) return '';
  return `<dl class="specs">${valid.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function renderConstruction(item) {
  const entries = (item.media?.construction || []).filter(entry => localAsset(entry.original || entry.image));
  if (!entries.length) return '';
  const current = entries.find(entry => entry.id === modelState.construction) || entries[0];
  const a = attrs(item);
  const hasInterior = Boolean(localAsset(current.image) && current.image !== current.original);

  return `<section class="section-block" id="construction-section" aria-labelledby="construction-title">
    <div>
      <span class="eyebrow">Конструкция</span>
      <h2 id="construction-title">${a.panelCount ? `Регулируемые лепестки (${e(a.panelCount)} шт.)` : 'Конструкция'}</h2>
    </div>
    <div class="construction-frame">
      ${imgTag(current.original || current.image, current.label, { loading: 'eager', shape: item.shape })}
      <span class="vis-badge">Оригинальное фото</span>
    </div>
    <div class="segments" role="group" aria-label="Положение лепестков">
      ${entries.map(entry => `
        <button type="button" data-construction="${e(entry.id)}" aria-pressed="${entry.id === current.id}">${e(entry.label)}</button>
      `).join('')}
    </div>
    <div class="inline-meta">
      <span>${a.panelRotationMaxDeg ? `Каждый лепесток поворачивается до ${e(a.panelRotationMaxDeg)}°` : 'Направляйте свет туда, где он нужен'}</span>
      ${hasInterior ? '<button type="button" class="text-link" data-scene>Посмотреть в интерьере</button>' : ''}
    </div>
  </section>`;
}

function renderInstallation(item) {
  const a = attrs(item);
  const installImg = localAsset(item.media?.installation);
  const detailImg = localAsset(item.media?.detail);
  if (!installImg && !detailImg && !a.base) return '';

  return `<section class="section-block" aria-labelledby="install-title">
    <div>
      <span class="eyebrow">Установка</span>
      <h2 id="install-title">${a.base ? `Подключение · цоколь ${e(a.base)}` : 'Подключение и детали'}</h2>
    </div>
    ${installImg ? `
      <figure class="install-frame">
        ${imgTag(item.media.installation, 'Цоколь лампы рядом с патроном', { loading: 'lazy', shape: item.shape })}
        <figcaption class="vis-badge">Визуализация</figcaption>
      </figure>
    ` : ''}
    ${detailImg && localAsset(item.media?.product) && !(item.media?.gallery?.length > 1) ? `
      <div class="holder-photos">
        <figure>${imgTag(item.media.product, 'Подвес целиком', { loading: 'lazy', shape: item.shape })}<figcaption>Подвес</figcaption></figure>
        <figure>${imgTag(item.media.detail, 'Патрон крупным планом', { loading: 'lazy', shape: item.shape })}<figcaption>Патрон крупным планом</figcaption></figure>
      </div>
    ` : ''}
    ${item.kind === 'grow_light' && a.base ? `<p class="lead">Для подключения нужен совместимый патрон ${e(a.base)}. Устанавливайте лампу при отключённом питании.</p>` : ''}
    ${item.kind === 'accessory' ? '<p class="lead">Перед покупкой проверьте совместимость с выбранной лампой и допустимую нагрузку.</p>' : ''}
  </section>`;
}

function renderPhotoCarousel(item, includeLight = false) {
  const a = attrs(item);
  const isLamp = item.kind === 'grow_light';
  const hasRealLight = includeLight && isLamp && Boolean(localAsset(item.media?.light?.off) && localAsset(item.media?.light?.on));
  const hasSimLight = includeLight && isLamp && !hasRealLight;
  const hasAnyLight = hasRealLight || hasSimLight;
  const tone = lightTone(item);
  const slideBadges = cardSpecBadges(item, 3);
  const gallery = (item.media?.gallery || []).filter(mediaUrl);
  const slides = [];

  if (hasRealLight) {
    const isInterior = item.media.light.kind === 'illustration';
    slides.push({ type: 'light-real', isInterior });
    gallery.forEach(src => slides.push({ type: 'img', src, isCover: false, badge: '' }));
  } else if (hasSimLight) {
    const coverSrc = localAsset(item.media?.cover);
    const heroSrc = coverSrc ? item.media.cover : (gallery[0] || item.media?.product);
    if (heroSrc) {
      slides.push({ type: 'light-sim', src: heroSrc, isCover: Boolean(coverSrc) });
      const rest = coverSrc ? gallery : gallery.slice(1);
      rest.forEach(src => slides.push({ type: 'img', src, isCover: false, badge: '' }));
    }
  } else {
    if (localAsset(item.media?.cover)) {
      slides.push({ type: 'img', src: item.media.cover, isCover: true, badge: 'Визуализация' });
    }
    if (gallery.length) {
      gallery.forEach(src => slides.push({ type: 'img', src, isCover: false, badge: '' }));
    } else if (mediaUrl(item.media?.product)) {
      slides.push({ type: 'img', src: item.media.product, isCover: false, badge: '' });
    }
  }

  if (!slides.length) {
    return `<div class="carousel-block"><div class="carousel-wrap"><div class="photo-carousel"><div class="photo-slide"><div class="hero-fallback">${shapeSvg(item.shape)}<span>${skuCode(item)}</span></div></div></div></div></div>`;
  }

  const renderSlideSpecs = () => slideBadges.length ? `
    <div class="slide-specs" aria-hidden="true">
      ${slideBadges.map(b => `<span class="spec-tag ${b.strong ? 'is-strong' : ''}">${b.dot ? `<i class="spec-dot ${b.dot}"></i>` : ''}${e(b.text)}</span>`).join('')}
    </div>
  ` : '';

  const multi = slides.length > 1;
  return `<div class="carousel-block">
    <div class="carousel-wrap" data-carousel-wrap>
      <div class="photo-carousel" data-carousel aria-label="Фотографии модели">
        ${slides.map((s, idx) => {
          if (s.type === 'light-real') {
            return `<div class="photo-slide is-cover">
              <div class="light-scene ${s.isInterior ? 'is-interior' : 'is-studio-light'} ${tone} ${modelState.light ? 'lit' : ''}">
                ${imgTag(item.media.light.off, `${item.name || item.sku} (выключен)`, { className: 'light-layer light-off', loading: 'eager', shape: item.shape })}
                ${imgTag(item.media.light.on, `${item.name || item.sku} (включён)`, { className: 'light-layer light-on', loading: 'eager', shape: item.shape })}
                <span class="light-glow" aria-hidden="true"></span>
                ${s.isInterior ? '<span class="vis-badge">Визуализация</span>' : renderSlideSpecs()}
                <div class="light-control">
                  <button type="button" class="light-switch" data-light disabled aria-pressed="${modelState.light}">
                    <span aria-hidden="true">☼</span>
                    <span data-light-label>${modelState.light ? 'Выключить свет' : 'Включить свет'}</span>
                  </button>
                </div>
                <p class="light-error" data-light-error role="status" hidden>Кадры не загрузились. Можно продолжить знакомство с лампой ниже.</p>
              </div>
            </div>`;
          }
          if (s.type === 'light-sim') {
            return `<div class="photo-slide is-cover">
              <div class="light-scene is-sim ${s.isCover ? 'is-interior' : 'is-studio-light'} ${tone} ${modelState.light ? 'lit' : ''}">
                ${imgTag(s.src, item.name || item.sku, { className: 'light-layer light-off', loading: 'eager', shape: item.shape })}
                <span class="light-glow" aria-hidden="true"></span>
                <span class="vis-badge sim-badge">Визуализация света</span>
                ${renderSlideSpecs()}
                <div class="light-control">
                  <button type="button" class="light-switch" data-light disabled aria-pressed="${modelState.light}">
                    <span aria-hidden="true">☼</span>
                    <span data-light-label>${modelState.light ? 'Выключить свет' : 'Включить свет'}</span>
                  </button>
                </div>
              </div>
            </div>`;
          }
          const isWebp = String(s.src || '').endsWith('.webp');
          return `<div class="photo-slide ${s.isCover ? 'is-cover' : ''} ${isWebp ? 'is-webp' : ''}">
            <button type="button" class="zoom-slide-btn" data-zoom-img="${e(s.src)}" data-zoom-title="Ракурс ${idx + 1} из ${slides.length}" aria-label="Увеличить фото ${idx + 1} из ${slides.length}">
              ${imgTag(s.src, `${item.name || item.sku}, кадр ${idx + 1}`, { loading: idx === 0 ? 'eager' : 'lazy', shape: item.shape })}
              <span class="zoom-hint" aria-hidden="true">⤢</span>
            </button>
            ${idx === 0 ? renderSlideSpecs() : ''}
            ${s.badge ? `<span class="vis-badge">${e(s.badge)}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
      ${multi ? `
        <button type="button" class="carousel-arrow prev" data-carousel-prev aria-label="Предыдущее фото" disabled>‹</button>
        <button type="button" class="carousel-arrow next" data-carousel-next aria-label="Следующее фото">›</button>
        <span class="carousel-count" data-carousel-count>1 / ${slides.length}</span>
      ` : ''}
    </div>
    ${multi ? `
      <div class="carousel-dots" data-carousel-dots>
        ${slides.map((_, idx) => `<button type="button" class="carousel-dot ${idx === 0 ? 'active' : ''}" data-carousel-dot="${idx}" aria-label="Фото ${idx + 1} из ${slides.length}"></button>`).join('')}
      </div>
    ` : ''}
    ${hasAnyLight ? `<p class="caption-center">${[a.spectrum, a.lightColor, unit(a.colorTemperatureK, 'К')].filter(Boolean).map(e).join(' · ')}</p>` : ''}
  </div>`;
}

function connectCarousel() {
  screen.querySelectorAll('[data-carousel-wrap]').forEach(wrap => {
    const rail = $('[data-carousel]', wrap);
    const prev = $('[data-carousel-prev]', wrap);
    const next = $('[data-carousel-next]', wrap);
    const count = $('[data-carousel-count]', wrap);
    const dotsWrap = wrap.parentElement?.querySelector('[data-carousel-dots]');
    const dots = dotsWrap ? [...dotsWrap.children] : [];
    const total = rail ? rail.children.length : 0;
    if (!rail || total <= 1) return;

    let current = 0;
    let lockUntil = 0;
    const sync = idx => {
      current = Math.max(0, Math.min(total - 1, idx));
      dots.forEach((d, i) => d.classList.toggle('active', i === current));
      if (prev) prev.disabled = current === 0;
      if (next) next.disabled = current === total - 1;
      if (count) count.textContent = `${current + 1} / ${total}`;
    };
    const goTo = idx => {
      const target = Math.max(0, Math.min(total - 1, idx));
      lockUntil = Date.now() + 450;
      sync(target);
      rail.scrollTo({ left: target * rail.clientWidth, behavior: 'smooth' });
    };

    rail.addEventListener('scroll', () => {
      if (Date.now() < lockUntil) return;
      const w = rail.clientWidth || 1;
      sync(Math.round(rail.scrollLeft / w));
    }, { passive: true });
    prev?.addEventListener('click', () => goTo(current - 1));
    next?.addEventListener('click', () => goTo(current + 1));
    dots.forEach((d, i) => d.addEventListener('click', () => goTo(i)));
  });
}

function quickFacts(item) {
  const a = attrs(item);
  const out = [];
  if (a.powerW != null) out.push(unit(a.powerW, 'Вт'));
  if (a.spectrum) out.push(e(a.spectrum));
  if (a.colorTemperatureK != null) out.push(unit(a.colorTemperatureK, 'К'));
  if (a.base) out.push(`Цоколь ${e(a.base)}`);
  if (a.cableLengthM != null) out.push(`Кабель ${unit(a.cableLengthM, 'м')}`);
  if (a.lengthM != null) out.push(`Лента ${unit(a.lengthM, 'м')}`);
  if (a.timer) out.push(`Таймер ${e(a.timer)}`);
  if (a.ratedLoadW != null) out.push(`До ${unit(a.ratedLoadW, 'Вт')}`);
  if (a.warrantyYears != null && out.length < 4) out.push(`Гарантия ${years(a.warrantyYears)}`);
  return out.slice(0, 5);
}

function modelScreen() {
  const item = route.item;
  const a = attrs(item);
  const showPkg = Boolean(item.purchase?.showPackage && localAsset(item.media?.package));
  const compat = compatibleSectionData(item);
  const facts = quickFacts(item);

  let basicSpecs = [
    ['Мощность', unit(a.powerW, 'Вт')],
    ['Фотосинтетический фотонный поток', a.photonFluxUmolS == null ? '' : `${unit(a.photonFluxUmolS, 'мкмоль/с')}${a.photonFluxMethod ? `<small>${e(a.photonFluxMethod)}</small>` : ''}`],
    ['Цветовая температура', unit(a.colorTemperatureK, 'К')],
    ['Цоколь / патрон', e(a.base)],
    ['Спектр', e(a.spectrum)],
    ['Длина кабеля', unit(a.cableLengthM, 'м')],
    ['Длина ленты', unit(a.lengthM, 'м')],
    ['Таймер', e(a.timer)],
    ['Макс. мощность нагрузки', unit(a.ratedLoadW, 'Вт')],
    ['Макс. весовая нагрузка', unit(a.maxWeightKg, 'кг')],
    ['Гарантия', years(a.warrantyYears)]
  ];

  let extraSpecs = [
    ['Оттенок свечения', e(a.lightColor)],
    ['Индекс цветопередачи Ra', e(a.ra)],
    ['Лепестки', a.panelCount != null ? `${e(a.panelCount)} шт.${a.panelRotationMaxDeg ? `, до ${e(a.panelRotationMaxDeg)}°` : ''}` : ''],
    ['Светодиодов на лепесток', e(a.ledsPerPanel)],
    ['Количество светодиодов', e(a.ledCount)],
    ['Номинальный срок службы', a.lifetimeHoursRated != null ? `${fmtNum(a.lifetimeHoursRated)} ч` : ''],
    ['Напряжение', a.voltageV?.min != null && a.voltageV?.max != null ? `${e(a.voltageV.min)}–${e(a.voltageV.max)} В` : ''],
    ['Степень защиты', e(a.ip)],
    ['Габариты', a.dimensionsMm ? `${e(a.dimensionsMm)} мм` : ''],
    ['Крепление', e(a.mounting)],
    ['Диммирование', a.dimmable == null ? '' : a.dimmable ? 'Да' : 'Нет'],
    ['Оснащение', (a.features || []).length ? a.features.map(e).join(', ') : '']
  ];

  if (catalog.attributes?.length) {
    // Порядок, названия, единицы и видимость задаёт справочник редактора.
    const rows = area => catalog.attributes.filter(d => d.section === area).map(d => {
      const raw = a[d.key];
      if (raw == null || raw === '' || (Array.isArray(raw) && !raw.length)) return [e(d.label), ''];
      let value = raw;
      if (d.type === 'range') {
        if (raw.min == null || raw.max == null) return [e(d.label), ''];
        value = raw.min === raw.max ? raw.min : raw.min + '–' + raw.max;
      } else if (d.type === 'bool') value = raw ? 'Да' : 'Нет';
      else if (Array.isArray(raw)) value = raw.join(', ');
      if (d.key === 'warrantyYears' && d.unit === 'лет') return [e(d.label), years(raw)];
      return [e(d.label), e(value) + (d.unit ? ' ' + e(d.unit) : '')];
    });
    basicSpecs = rows('main');
    extraSpecs = rows('more');
  }
  return `<section class="page model-page">
    <div class="model-bar">
      <a class="back" href="#stand"><span aria-hidden="true">‹</span> Все модели</a>
      ${item.article ? `<button type="button" class="art-chip" data-copy="${e(item.article)}" aria-label="Скопировать артикул ${e(item.article)}">Арт. ${e(item.article)}</button>` : ''}
    </div>

    ${renderPhotoCarousel(item, Boolean(item.media?.light?.show && item.media.light.on && item.media.light.off))}

    <div class="model-head">
      <div class="model-sku">${skuCode(item)}</div>
      <h1>${displayName(item)}</h1>
      ${facts.length ? `<div class="fact-pills">${facts.map(f => `<span class="fact-pill">${f}</span>`).join('')}</div>` : ''}
      ${item.summary ? `<p class="model-summary">${e(item.summary)}</p>` : ''}
    </div>

    ${variantLinks(item)}
    ${renderConstruction(item)}
    ${renderModelReviews(item)}
    ${renderInstallation(item)}

    <section class="paper-card" aria-labelledby="passport-title">
      <div class="shelf-head">
        <span class="paper-eyebrow">Как найти на стенде</span>
        <h2 id="passport-title">${showPkg ? 'Упаковка и характеристики' : 'Артикул и характеристики'}</h2>
      </div>
      ${showPkg || item.article ? `
        <div class="shelf-row ${showPkg ? 'has-pkg' : ''}">
          ${showPkg ? `
            <button type="button" class="pkg-thumb-btn" data-pkg-zoom aria-label="Открыть фото упаковки крупнее">
              ${imgTag(item.media.package, 'Упаковка ' + (item.sku || item.id), { loading: 'lazy', shape: item.shape })}
              <span class="pkg-zoom-tag" aria-hidden="true">↗</span>
            </button>
          ` : ''}
          ${item.article ? `
            <div class="article-col">
              <small>Артикул на коробке</small>
              <strong>${e(item.article)}</strong>
              ${item.gtin ? `<small>GTIN ${e(item.gtin)}</small>` : ''}
              <button type="button" class="copy-btn" data-copy="${e(item.article)}">Скопировать артикул</button>
              <p class="copy-status" data-copy-note role="status"></p>
            </div>
          ` : ''}
        </div>
      ` : ''}
      ${renderSpecsRows(basicSpecs) || '<p>Характеристики уточняются.</p>'}
      ${extraSpecs.some(([, v]) => v !== '' && v != null) ? `
        <details class="more-specs">
          <summary>Все характеристики</summary>
          ${renderSpecsRows(extraSpecs)}
        </details>
      ` : ''}
    </section>

    ${compat.items.length ? `
      <section class="section-block" aria-labelledby="compat-title">
        <div>
          <span class="eyebrow">Совместимость</span>
          <h2 id="compat-title">${e(compat.title)}</h2>
          ${compat.subtitle ? `<p class="lead">${e(compat.subtitle)}</p>` : ''}
        </div>
        <div class="peers-rail">
          ${compat.items.map(peer => `
            <a class="peer-card" href="#model/${idEnc(peer)}" data-open-model="${e(peer.id)}">
              <div class="peer-thumb">${imgTag(peer.media?.product, peer.name || peer.sku, { loading: 'lazy', shape: peer.shape })}</div>
              <div class="peer-body">
                <div class="peer-name">${shortName(peer)}</div>
                <div class="peer-chip">${e((peer.chips || [])[0] || peer.article || '')}</div>
              </div>
            </a>
          `).join('')}
        </div>
      </section>
    ` : ''}

    <a class="button outline" href="#stand">Ко всем моделям стенда (${available.length})</a>
  </section>`;
}

/* ==================== LIGHT PRELOAD & SHEETS ==================== */
function readyImage(img) {
  if (img.complete) return Promise.resolve(img.naturalWidth > 0);
  return new Promise(resolve => {
    img.addEventListener('load', () => resolve(true), { once: true });
    img.addEventListener('error', () => resolve(false), { once: true });
  });
}

async function connectLight() {
  const button = $('[data-light]', screen);
  const layers = [...screen.querySelectorAll('.light-layer')];
  if (!button) return;
  const loaded = await Promise.all(layers.map(readyImage));
  if (!button.isConnected) return;
  if (!loaded.length || loaded.includes(false)) {
    const err = $('[data-light-error]', screen);
    if (err) err.hidden = false;
    return;
  }
  button.disabled = false;
}

function closeSheet(restore = false) {
  const previous = openedBy;
  if (sheet.open && sheet.close) sheet.close();
  else sheet.removeAttribute('open');
  document.documentElement.classList.remove('has-sheet');
  sheetContent.replaceChildren();
  openedBy = null;
  if (restore && previous?.isConnected) previous.focus({ preventScroll: true });
}

function openStandMenu(trigger) {
  const groups = (catalog.groups || []).filter(g => g.id === 'all' || available.some(item => inGroup(item, g.id)));
  const groupBtns = groups.map(g => {
    const count = modelsFor(g.id).length;
    return `<a class="button outline menu-group-btn" href="#stand/${e(g.id)}"><span>${e(g.label)}</span><span class="menu-group-count">${count}</span></a>`;
  }).join('');

  showSheet(
    `${e(catalog.stands[stand].name)} стенд · ${available.length}`,
    `<div class="menu-search-wrap">
      <input type="search" id="stand-search" class="menu-search-input" placeholder="Артикул (Б00...) или название модели" autocomplete="off" inputmode="search" aria-label="Поиск по артикулу или названию">
      <div class="menu-search-results" id="menu-search-results" hidden></div>
    </div>
    <div class="sheet-actions" id="menu-groups">${groupBtns}</div>`,
    trigger
  );

  const input = $('#stand-search', sheet);
  const resultsEl = $('#menu-search-results', sheet);
  const groupsEl = $('#menu-groups', sheet);
  if (!input || !resultsEl || !groupsEl) return;

  input.addEventListener('input', () => {
    const raw = input.value.trim();
    const norm = key(raw);
    if (!norm) {
      resultsEl.hidden = true;
      resultsEl.replaceChildren();
      groupsEl.hidden = false;
      return;
    }
    groupsEl.hidden = true;
    resultsEl.hidden = false;
    const matches = available.filter(item => {
      const hay = key([item.article, item.id, item.sku, item.shortName, item.name].filter(Boolean).join(' '));
      return hay.includes(norm);
    }).slice(0, 10);

    if (!matches.length) {
      resultsEl.innerHTML = '<p class="menu-empty">На этом стенде такая модель не найдена. Проверьте цифры артикула.</p>';
      return;
    }
    resultsEl.innerHTML = matches.map(item => `
      <a class="menu-result-row" href="#model/${idEnc(item)}" data-open-model="${e(item.id)}">
        <span class="menu-result-thumb">${imgTag(item.media?.cover || item.media?.product, item.name || item.sku, { loading: 'eager', shape: item.shape })}</span>
        <span class="menu-result-info">
          <strong>${shortName(item)}</strong>
          <small>${e([item.article ? `Арт. ${item.article}` : '', (item.chips || [])[0]].filter(Boolean).join(' · '))}</small>
        </span>
        <span class="menu-result-arrow" aria-hidden="true">›</span>
      </a>
    `).join('');
  });
}

function showSheet(title, html, trigger) {
  if (sheet.open) closeSheet();
  openedBy = trigger;
  sheetContent.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">${title}</h2><button type="button" class="close" aria-label="Закрыть" data-close>×</button></div>${html}`;
  document.documentElement.classList.add('has-sheet');
  if (sheet.showModal) sheet.showModal();
  else sheet.setAttribute('open', '');
  $('[data-close]', sheet)?.focus();
}

const copyFeedback = new WeakMap();

async function copyArticle(text, trigger) {
  const note = $('[data-copy-note]', screen);
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const field = document.createElement('textarea');
      field.value = text;
      field.readOnly = true;
      field.className = 'copy-field';
      screen.append(field);
      field.select();
      const ok = document.execCommand('copy');
      field.remove();
      trigger?.focus();
      if (!ok) throw new Error('Clipboard unavailable');
    }
    if (note) note.textContent = 'Артикул скопирован.';
    if (trigger?.classList?.contains('art-chip')) {
      // Повторное нажатие продлевает подтверждение. Вернуть артикул может только последний таймер.
      const feedback = { label: copyFeedback.get(trigger)?.label ?? trigger.textContent };
      copyFeedback.set(trigger, feedback);
      trigger.textContent = 'Скопировано ✓';
      setTimeout(() => {
        if (copyFeedback.get(trigger) !== feedback) return;
        copyFeedback.delete(trigger);
        if (trigger.isConnected) trigger.textContent = feedback.label;
      }, 1600);
    }
    track('copy_article', { article: text });
  } catch {
    if (note) note.textContent = 'Выделите артикул, чтобы скопировать вручную.';
  }
}

/* ==================== ROUTER & RENDER ==================== */
function decode(seg) {
  try { return decodeURIComponent(seg || ''); } catch { return ''; }
}

function readRoute() {
  if (!location.hash && query.has('sku')) {
    const item = find(query.get('sku'));
    if (item) return { view: 'model', item };
  }
  const [view, first = ''] = location.hash.slice(1).split('/').map(decode);
  if (view === 'model') {
    const item = find(first);
    if (item) return { view: 'model', item };
    return { view: 'stand', group: 'all' };
  }
  if (view === 'stand') {
    const validGroup = (catalog.groups || []).some(g => g.id === first);
    return { view: 'stand', group: validGroup ? first : 'all' };
  }
  return { view: 'stand', group: 'all' };
}

function render(focus = false) {
  if (!catalog) return;
  closeSheet();
  closeStory();
  pauseAllVideos();
  const prev = route;
  route = readRoute();

  if (route.view === 'model') {
    const switchedModel = modelState.id !== route.item.id;
    if (switchedModel) {
      modelState.id = route.item.id;
      modelState.light = false;
      modelState.construction = null;
      modelState.reviewFilter = 'all';
      audioState.transcriptOpen = false;
      if (audioState.skuId !== route.item.id) {
        resetAudioPlayback(true);
      }
      track('open_model', { sku: route.item.id, article: route.item.article });
    }
    screen.innerHTML = modelScreen();
    renderAudioDock();
    connectLight();
    connectCarousel();
    if (switchedModel && audioState.autoTour && guideAudio.paused) {
      startAudioForItem(route.item, { fromAutoTour: true });
    }
  } else {
    audioState.transcriptOpen = false;
    renderAudioDock();
    screen.innerHTML = standScreen();
    screen.querySelectorAll('img[data-photo]').forEach(img => {
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('loaded');
        img.parentElement?.querySelector('.hero-fallback')?.remove();
      }
    });
    track('view_stand', { stand, group: route.group });
  }

  if (focus) {
    screen.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

/* ==================== CATALOG & DESKTOP GATE ==================== */
async function loadCatalog() {
  if (gettingCatalog) return;
  gettingCatalog = true;
  screen.innerHTML = '<p class="message" role="status">Загрузка…</p>';
  try {
    const readPart = async name => {
      const response = await fetch('./data/' + name + '.json', {cache: 'no-cache'});
      if (!response.ok) throw new Error('Catalog unavailable');
      return response.json();
    };
    catalog = demo ? demo.catalog : await readPart('catalog');
    if (!demo && catalog.layout === 'stands-v3') {
      const [products, groups, stands, attributes, reviews] = await Promise.all(
        ['products','groups','stands','attributes','reviews'].map(readPart)
      );
      for (const p of products) p.reviews = reviews[p.id] || [];
      Object.assign(catalog,{products,groups,stands,attributes});
    }
    const projectLabel = $('.project');
    if (projectLabel) projectLabel.textContent = catalog.copy?.brand || 'Ближе к свету';
    if (catalog.project) document.title = catalog.project;
    const requested = query.get('stand') || '';
    stand = Object.hasOwn(catalog.stands, requested) ? requested : catalog.defaultStand;
    if (requested && catalog.retiredStands?.includes(requested) && !Object.hasOwn(catalog.stands, requested)) {
      screen.innerHTML = '<section class="page"><h1>Этот стенд больше не обслуживается</h1><p>Проверьте QR-код на стенде.</p></section>';
      return;
    }
    const byId = new Map(catalog.products.map(item => [item.id, item]));
    available = [...new Set(catalog.stands[stand].uniqueProductIds)]
      .map(pid => byId.get(pid))
      .filter(item => item && catalog.publicStatuses.includes(item.status))
      .sort((a, b) => {
        if (catalog.stands[stand].manualOrder) return 0;
        const va = videoReviewCount(a);
        const vb = videoReviewCount(b);
        if ((vb > 0) !== (va > 0)) return vb > 0 ? 1 : -1;
        if (vb !== va) return vb - va;
        if ((b.kind === 'grow_light') !== (a.kind === 'grow_light')) return b.kind === 'grow_light' ? 1 : -1;
        return 0;
      });

    const logo = $('.logo img');
    const logoSrc = localAsset(catalog.commonMedia?.logo);
    if (logoSrc && logo && logo.getAttribute('src') !== logoSrc) logo.src = logoSrc;
    if (standBadge) standBadge.textContent = `${catalog.stands[stand].name} стенд · ${available.length}`;

    track('qr_open', { stand, count: available.length });
    render();
  } catch {
    catalog = undefined;
    screen.innerHTML = '<section class="page"><h1>Каталог не загрузился</h1><p class="lead">Проверьте подключение и попробуйте ещё раз.</p><button type="button" class="button primary" data-retry>Повторить</button></section>';
  } finally {
    gettingCatalog = false;
  }
}

document.addEventListener('load', event => {
  if (event.target.matches?.('img[data-photo]')) {
    event.target.classList.add('loaded');
    event.target.parentElement?.querySelector('.hero-fallback')?.remove();
  }
}, true);

document.addEventListener('error', event => {
  if (event.target.matches?.('img[data-photo]')) handleImgError(event.target);
}, true);

// Auto-pause audio guide whenever ANY review video starts playing
document.addEventListener('play', event => {
  if (event.target.matches?.('video')) {
    pauseAllVideos(event.target);
    if (!guideAudio.paused) {
      audioState.pausedByVideo = true;
      guideAudio.pause();
      track('audio_pause', { sku: audioState.skuId, reason: 'video_started' });
    }
  }
}, true);

root.addEventListener('click', event => {
  const el = event.target.closest('button, a');
  if (!el) return;

  // Synchronous audio trigger inside click gesture for Opt-In Auto-Tour on iOS/Android
  if (el.matches('[data-open-model]') && audioState.autoTour) {
    const targetItem = find(el.dataset.openModel);
    if (targetItem && audioSrcFor(targetItem)) {
      startAudioForItem(targetItem, { fromAutoTour: true });
    }
  }

  if (el.matches('[data-menu]') && catalog) {
    openStandMenu(el);
  }
  if (el.matches('[data-zoom-img]')) {
    const src = el.dataset.zoomImg;
    const title = el.dataset.zoomTitle || 'Фото модели';
    if (localAsset(src)) {
      showSheet(
        e(title),
        `<div class="scene-photo is-light is-zoom">${imgTag(src, title, { loading: 'eager', shape: route?.item?.shape })}</div>`,
        el
      );
    }
  }
  if (el.matches('[data-retry]')) loadCatalog();
  if (el.matches('[data-audio-play]')) toggleAudioPlay();
  if (el.matches('[data-audio-speed]')) cycleAudioSpeed();
  if (el.matches('[data-auto-tour]')) toggleAutoTour();
  if (el.matches('[data-transcript]')) {
    audioState.transcriptOpen = !audioState.transcriptOpen;
    track('audio_transcript', { open: audioState.transcriptOpen, sku: route?.item?.id });
    renderAudioDock();
  }
  if (el.matches('[data-light]')) {
    modelState.light = !modelState.light;
    $('.light-scene', screen)?.classList.toggle('lit', modelState.light);
    el.setAttribute('aria-pressed', String(modelState.light));
    const lbl = $('[data-light-label]', screen);
    if (lbl) lbl.textContent = modelState.light ? 'Выключить свет' : 'Включить свет';
    track('light_toggle', { sku: route.item.id, enabled: modelState.light });
  }
  if (el.matches('[data-construction]')) {
    modelState.construction = el.dataset.construction;
    const section = $('#construction-section', screen);
    if (section) {
      section.outerHTML = renderConstruction(route.item);
      const nextBtn = [...screen.querySelectorAll('[data-construction]')].find(btn => btn.dataset.construction === modelState.construction);
      nextBtn?.focus({ preventScroll: true });
    }
    track('construction_change', { sku: route.item.id, state: modelState.construction });
  }
  if (el.matches('[data-scene]')) {
    const entries = route.item.media?.construction || [];
    const current = entries.find(entry => entry.id === modelState.construction) || entries[0];
    if (current && localAsset(current.image)) {
      showSheet(
        e(current.label),
        `<div class="scene-photo">${imgTag(current.image, current.label, { loading: 'eager', shape: route.item.shape })}</div><p class="lead">Визуализация в интерьере</p>`,
        el
      );
    }
  }
  if (el.matches('[data-gallery]')) {
    const images = (route.item.media?.gallery || []).filter(mediaUrl);
    if (images.length) {
      showSheet(
        'Фотографии модели',
        `<div class="gallery">${images.map((path, i) => `<figure>${imgTag(path, `Ракурс ${i + 1}`, { loading: 'lazy', shape: route.item.shape })}</figure>`).join('')}</div>`,
        el
      );
    }
  }
  if (el.matches('[data-review-filter]')) {
    modelState.reviewFilter = el.dataset.reviewFilter;
    const oldSection = $('#model-reviews-title', screen)?.closest('section');
    if (oldSection) {
      oldSection.outerHTML = renderModelReviews(route.item);
      const activeBtn = [...screen.querySelectorAll('[data-review-filter]')].find(btn => btn.dataset.reviewFilter === modelState.reviewFilter);
      activeBtn?.focus({ preventScroll: true });
    }
    track('review_filter', { sku: route.item.id, topic: modelState.reviewFilter });
  }
  if (el.matches('[data-open-story]')) {
    openStory(el.dataset.storyScope, Number(el.dataset.openStory), el);
  }
  if (el.matches('[data-pkg-zoom]')) {
    const pkg = localAsset(route?.item?.media?.package);
    if (pkg) {
      showSheet(
        `Упаковка · ${e(route.item.article || route.item.sku)}`,
        `<div class="scene-photo is-light">${imgTag(route.item.media.package, 'Упаковка ' + (route.item.sku || route.item.id), { loading: 'eager', shape: route.item.shape })}</div>`,
        el
      );
    }
  }
  if (el.matches('[data-copy]')) copyArticle(el.dataset.copy, el);
});

function storyStep(delta) {
  const nextIdx = activeStoryIndex + delta;
  if (nextIdx < 0) {
    const v = $('video.story-video', storyContent);
    if (v) v.currentTime = 0;
    return;
  }
  if (nextIdx >= activeStories.length) {
    closeStory(true);
    return;
  }
  activeStoryIndex = nextIdx;
  storyCaptionExpanded = false;
  renderStoryViewer();
}

storyDialog.addEventListener('click', event => {
  if (event.target === storyDialog || event.target.closest('[data-story-close]')) {
    closeStory(true);
    return;
  }
  if (event.target.closest('[data-story-mute]')) {
    const v = $('video.story-video', storyContent);
    if (v) {
      v.muted = !v.muted;
      storyMuted = v.muted;
      const btn = $('[data-story-mute]', storyContent);
      if (btn) {
        btn.innerHTML = soundSvg(v.muted);
        btn.setAttribute('aria-label', v.muted ? 'Включить звук' : 'Выключить звук');
      }
    }
    return;
  }
  if (event.target.closest('[data-caption-expand]')) {
    storyCaptionExpanded = !storyCaptionExpanded;
    const card = $('.story-glass-card', storyContent);
    const btn = $('[data-caption-expand]', storyContent);
    if (card) card.classList.toggle('is-expanded', storyCaptionExpanded);
    if (btn) btn.textContent = storyCaptionExpanded ? 'Свернуть' : 'Читать полностью';
    return;
  }
  if (event.target.closest('[data-story-toggle]')) {
    const v = $('video.story-video', storyContent);
    if (v) {
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    }
    return;
  }
  if (event.target.closest('[data-story-prev]')) {
    storyStep(-1);
    return;
  }
  if (event.target.closest('[data-story-next]')) {
    storyStep(1);
    return;
  }
  const jump = event.target.closest('[data-story-jump]');
  if (jump) {
    if (audioState.autoTour) {
      const targetItem = find(jump.dataset.storyJump);
      if (targetItem && audioSrcFor(targetItem)) startAudioForItem(targetItem, { fromAutoTour: true });
    }
    closeStory(false);
  }
});

let storyTouchStart = null;
storyDialog.addEventListener('touchstart', event => {
  const t = event.touches?.[0];
  if (!t) return;
  storyTouchStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
storyDialog.addEventListener('touchend', event => {
  if (!storyTouchStart) return;
  const t = event.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - storyTouchStart.x;
  const dy = t.clientY - storyTouchStart.y;
  storyTouchStart = null;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    storyStep(dx < 0 ? 1 : -1);
  } else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.4) {
    closeStory(true);
  }
}, { passive: true });

storyDialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowRight') storyStep(1);
  else if (event.key === 'ArrowLeft') storyStep(-1);
  else if (event.key === ' ') {
    event.preventDefault();
    const v = $('video.story-video', storyContent);
    if (v) v.paused ? v.play().catch(() => {}) : v.pause();
  }
});
storyDialog.addEventListener('cancel', event => { event.preventDefault(); closeStory(true); });

// Interactive audio guide seek scrubber (click + drag + keyboard)
let audioScrubbing = false;
function scrubFromEvent(bar, event) {
  const rect = bar.getBoundingClientRect();
  if (!rect.width) return;
  const x = event.clientX ?? event.touches?.[0]?.clientX ?? 0;
  seekAudioToRatio((x - rect.left) / rect.width);
}
audioDock.addEventListener('pointerdown', event => {
  const bar = event.target.closest('[data-audio-seek]');
  if (!bar) return;
  audioScrubbing = true;
  scrubFromEvent(bar, event);
  try { bar.setPointerCapture?.(event.pointerId); } catch {}
});
audioDock.addEventListener('pointermove', event => {
  if (!audioScrubbing) return;
  const bar = $('[data-audio-seek]', audioDock);
  if (bar) scrubFromEvent(bar, event);
});
audioDock.addEventListener('pointerup', () => { audioScrubbing = false; });
audioDock.addEventListener('pointercancel', () => { audioScrubbing = false; });
audioDock.addEventListener('keydown', event => {
  const bar = event.target.closest('[data-audio-seek]');
  if (!bar) return;
  const total = audioDuration();
  if (!total) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); seekAudioToRatio((audioState.currentTime + 5) / total); }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); seekAudioToRatio((audioState.currentTime - 5) / total); }
});

sheet.addEventListener('click', event => {
  if (event.target === sheet || event.target.closest('[data-close]')) closeSheet(true);
  const anchor = event.target.closest('a[href^="#"]');
  if (anchor) {
    if (anchor.matches('[data-open-model]') && audioState.autoTour) {
      const targetItem = find(anchor.dataset.openModel);
      if (targetItem && audioSrcFor(targetItem)) startAudioForItem(targetItem, { fromAutoTour: true });
    }
    closeSheet();
    if (anchor.hash === location.hash) event.preventDefault();
  }
});
sheet.addEventListener('cancel', event => { event.preventDefault(); closeSheet(true); });
window.addEventListener('hashchange', () => render(true));

root.hidden = false;
loadCatalog();
