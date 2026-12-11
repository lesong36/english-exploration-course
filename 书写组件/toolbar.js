const article = document.querySelector('main article, article main') || document.querySelector('main, article');
article.dataset.sxContent = '';
const courseId = document.currentScript.dataset.course;
const courseName = document.title;
const storageKey = 'sx4-study-v1-' + courseId;
const bar = document.createElement('div');
bar.dataset.sxToolbar = '';
bar.setAttribute('role', 'group');
bar.setAttribute('aria-label', '学习工具');
bar.innerHTML = `
  <div class="sx-group"><a class="sx-index" href="../index.html">课程索引</a></div>
  <div class="sx-group" role="group" aria-label="学习模式">
    <button data-tool="read">阅读</button><button data-tool="pen">手写</button><button data-tool="highlight">荧光笔</button><button data-tool="line">直线</button><button data-tool="eraser">橡皮</button>
  </div>
  <div class="sx-group">
    <div class="sx-colors"><button class="sx-current-color" aria-expanded="false" aria-label="画笔颜色"><i class="sx-swatch"></i>笔色 / 粗细</button><div class="sx-palette" role="group" aria-label="画笔颜色" hidden></div></div>
    <button data-cmd="undo">撤销</button><button data-cmd="redo">重做</button>
  </div>
  <div class="sx-group"><button data-cmd="locate" hidden title="显示最近一笔的位置"></button><button data-cmd="save">保存</button><button data-cmd="export">导出记录</button></div>`;
document.body.prepend(bar);
const toast = document.createElement('div');
toast.className = 'sx-toast';
toast.setAttribute('role', 'status');
toast.hidden = true;
document.body.append(toast);
let toastTimer;
function notice(text, persist = false) {
  clearTimeout(toastTimer);
  toast.textContent = text;
  toast.hidden = false;
  if (!persist) toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
}

let dirty = false;
let writeTimer;
let lastStored = null;
const paper = createStudyPaper(article, changed);
const ink = createInk(article, changed);
const button = name => bar.querySelector('[data-cmd="' + name + '"]');
let tool = 'read';
function syncHistory() {
  const history = ink.getHistory();
  const n = ink.getStrokes().length;
  button('locate').hidden = !n;
  button('locate').textContent = '定位笔迹 (' + n + ')';
  button('undo').disabled = tool === 'read' || !history.undo;
  button('redo').disabled = tool === 'read' || !history.redo;
}
function changed() {
  dirty = true;
  syncHistory();
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => save(false), 350);
}
function snapshot() {
  return {version:1, course:courseId, savedAt:new Date().toISOString(),
    strokes:ink.getStrokes(), paper:paper.getState()};
}
function save(manual) {
  if (manual) ink.flush();
  clearTimeout(writeTimer);
  if (!dirty && !manual) return;
  try {
    if (localStorage.getItem(storageKey) !== lastStored) {
      notice('此课件在另一页面有新记录。请先导出本页记录。', true);
      return;
    }
    const serialized = JSON.stringify(snapshot());
    localStorage.setItem(storageKey, serialized);
    if (manual && localStorage.getItem(storageKey) !== serialized) throw new Error('Save verification failed');
    lastStored = serialized;
    dirty = false;
    if (manual) notice('已保存 ' + ink.getStrokes().length + ' 笔及草稿');
  } catch {
    notice('此浏览器未能保存批注，请用「导出记录」备份。', true);
  }
}
function loadRecord(raw) {
  if (raw) {
    const record = JSON.parse(raw);
    if (record.version !== 1 || record.course !== courseId || !Array.isArray(record.strokes))
      throw new Error('Invalid course record');
    paper.restore(record.paper);
    ink.restore(record.strokes);
  }
  lastStored = raw;
  dirty = false;
  clearTimeout(writeTimer);
}
try { loadRecord(localStorage.getItem(storageKey)); }
catch { notice('无法读取本地批注，可用「导出记录」保存本次学习。', true); }
window.addEventListener('storage', event => {
  if (event.key !== storageKey || dirty || !event.newValue) return;
  try { loadRecord(event.newValue); syncHistory(); } catch { notice('其他页面的批注读取失败'); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') finishSession();
});
function finishSession() { ink.flush(); save(false); }
window.addEventListener('pagehide', finishSession);

const picker = bar.querySelector('.sx-current-color');
const palette = bar.querySelector('.sx-palette');
const colors = [['蓝色','#224e96'], ['红色','#bb352d'], ['墨色','#21323d'], ['绿色','#257347']];
const widths = [['细',0.6], ['标准',1], ['粗',1.8]];
const highlightColors = [['黄色','#ffc824'], ['粉色','#ef75a4'], ['绿色','#55bd71'], ['蓝色','#55a4e3']];
let highlightColor = highlightColors[0][1], highlightWidth = 1;
let brushColor = colors[0][1], brushWidth = 1;
try {
  const saved = JSON.parse(localStorage.getItem('sx4-brush') || '{}');
  if (colors.some(([,value]) => value === saved.color)) brushColor = saved.color;
  if (widths.some(([,value]) => value === saved.width)) brushWidth = saved.width;
} catch {}
try {
  const saved = JSON.parse(localStorage.getItem('sx4-highlighter') || '{}');
  if (highlightColors.some(([,value]) => value === saved.color)) highlightColor = saved.color;
  if (widths.some(([,value]) => value === saved.width)) highlightWidth = saved.width;
} catch {}
function applyBrush(remember) {
  const highlighting = tool === 'highlight';
  const selectedColor = highlighting ? highlightColor : brushColor;
  const selectedWidth = highlighting ? highlightWidth : brushWidth;
  const choices = highlighting ? highlightColors : colors;
  ink.setColor(selectedColor);
  ink.setThickness(selectedWidth);
  picker.style.setProperty('--swatch', selectedColor);
  palette.style.setProperty('--swatch', selectedColor);
  palette.style.setProperty('--sample-width', (highlighting ? 10 * selectedWidth : 2.8 * selectedWidth) + 'px');
  palette.style.setProperty('--sample-opacity', highlighting ? '0.45' : '1');
  const colorName = choices.find(([,value]) => value === selectedColor)[0];
  const widthName = widths.find(([,value]) => value === selectedWidth)[0];
  picker.setAttribute('aria-label',(highlighting ? '荧光笔' : '画笔') + '颜色和粗细，当前' + colorName + '、' + widthName);
  for (const b of palette.querySelectorAll('[data-color]')) {
    const visible = b.dataset.palette === (highlighting ? 'highlight' : 'pen');
    b.hidden = !visible;
    b.setAttribute('aria-pressed', String(visible && b.dataset.color === selectedColor));
  }
  for (const b of palette.querySelectorAll('[data-width]'))
    b.setAttribute('aria-pressed', String(Number(b.dataset.width) === selectedWidth));
  if (remember) {
    try { localStorage.setItem(highlighting ? 'sx4-highlighter' : 'sx4-brush', JSON.stringify({color:selectedColor,width:selectedWidth})); } catch {}
  }
}
function closePalette() {
  palette.hidden = true;
  picker.setAttribute('aria-expanded','false');
}
for (const [paletteName, options] of [['pen', colors], ['highlight', highlightColors]]) {
  for (const [name,color] of options) {
    const swatch = document.createElement('button');
    swatch.dataset.color = color;
    swatch.dataset.palette = paletteName;
    swatch.title = name;
    swatch.setAttribute('aria-label', name);
    swatch.style.setProperty('--swatch',color);
    swatch.innerHTML = '<i class="sx-swatch"></i>';
    swatch.onclick = () => {
      if (paletteName === 'highlight') highlightColor = color;
      else brushColor = color;
      applyBrush(true);
    };
    palette.append(swatch);
  }
}
const widthRow = document.createElement('div');
widthRow.className = 'sx-widths';
for (const [label, width] of widths) {
  const option = document.createElement('button');
  option.textContent = label;
  option.dataset.width = width;
  option.onclick = () => {
    if (tool === 'highlight') highlightWidth = width;
    else brushWidth = width;
    applyBrush(true);
  };
  widthRow.append(option);
}
const previewLine = document.createElement('div');
previewLine.className = 'sx-preview-line';
previewLine.setAttribute('aria-hidden','true');
palette.append(widthRow, previewLine);
picker.onclick = () => {
  palette.hidden = !palette.hidden;
  picker.setAttribute('aria-expanded', String(!palette.hidden));
  if (!palette.hidden) {
    const rect = picker.getBoundingClientRect();
    palette.style.left = Math.max(6, Math.min(rect.left, innerWidth - palette.offsetWidth - 6)) + 'px';
    palette.style.bottom = (innerHeight - rect.top + 5) + 'px';
  }
};
document.addEventListener('pointerdown', event => {
  if (!palette.hidden && !event.target.closest('.sx-colors')) closePalette();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !palette.hidden) { closePalette(); picker.focus(); }
});
function selectTool(name) {
  closePalette();
  tool = name;
  document.body.classList.toggle('sx-writing', name !== 'read');
  ink.setTool(name);
  picker.disabled = !['pen','line','highlight'].includes(name);
  applyBrush(false);
  for (const option of bar.querySelectorAll('[data-tool]'))
    option.setAttribute('aria-pressed', String(option.dataset.tool === name));
  syncHistory();
}
const entry = document.createElement('button');
entry.type = 'button';
entry.setAttribute('data-ink-control', '');
entry.textContent = '✎ 开始手写';
entry.style.cssText = 'display:inline-block;padding:10px 18px;margin:8px 0;color:white;background:#2358a4;border:0;border-radius:8px;font:600 16px system-ui;cursor:pointer';
entry.onclick = () => { selectTool('pen'); notice('已开启手写，用 Apple Pencil 在正文上书写'); };
const title = article.querySelector('h1,h2');
if (title) title.after(entry);
bar.querySelectorAll('[data-tool]').forEach(option => {
  if (option.dataset.tool === 'eraser') option.title = '切换橡皮，再点一次回到手写';
  option.onclick = () => selectTool(tool === 'eraser' && option.dataset.tool === 'eraser' ? 'pen' : option.dataset.tool);
});
button('undo').onclick = () => { ink.undo(); syncHistory(); };
button('redo').onclick = () => { ink.redo(); syncHistory(); };
button('save').onclick = () => save(true);
button('export').onclick = () => {
  const record = {...snapshot(), title:courseName, exercises:paper.getExercises()};
  const blob = new Blob([JSON.stringify(record,null,2)],{type:'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = '英语学习-' + courseId + '-学习记录-' + record.savedAt.slice(0,10) + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),60000);
  notice('已生成含笔迹和练习情况的学习记录');
};

function fit() {
  document.documentElement.style.setProperty('--sx-bar-height', bar.offsetHeight + 'px');
  closePalette();
}
document.documentElement.classList.add('sx-ready');
applyBrush(false);
selectTool(ink.getStrokes().length ? 'pen' : 'read');
button('locate').onclick = () => { selectTool('pen'); ink.locate(); };
fit();
window.addEventListener('resize',fit);
if ('ResizeObserver' in window) new ResizeObserver(fit).observe(bar);
