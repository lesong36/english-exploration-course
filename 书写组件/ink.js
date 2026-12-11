function createInk(article, onChange) {
  const controls = '[data-ink-ignore],[data-ink-control]';
  const ignored = controls + ',[data-scratch-key],.sx-paper';
  const blocks = new Map();
  const keys = new WeakMap();
  let section = 'intro', ordinal = 0;
  for (const element of article.children) {
    if (element.matches(ignored)) continue;
    if (element.matches('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]')) {
      section = element.id;
      ordinal = 0;
    }
    const key = section + ':' + ordinal++;
    blocks.set(key, element);
    keys.set(element, key);
  }

  let mode = 'read', color = '#2358a4', thickness = 1;
  let strokes = [], past = [], future = [], gesture = null, frame = 0;
  const nested = 'img,svg,canvas,td,th,figure,fieldset,.question,.calcrow,.exercise,.formula,p,li,h1,h2,h3,h4,h5,h6,section';
  const children = node => Array.from(node.children).filter(child => !child.matches(ignored));

  function targetAt(node, y) {
    const pad = node.closest('[data-scratch-key]');
    if (pad) return {element: pad, key: 'pad/' + pad.dataset.scratchKey};
    let block = node;
    while (block && block.parentElement !== article) block = block.parentElement;
    if (!keys.has(block)) {
      if (node !== article) return null;
      let closest, gap = Infinity;
      for (const el of blocks.values()) {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        const d = Math.max(b.top - y, y - b.bottom, 0);
        if (d < gap) { closest = el; gap = d; }
        if (b.top > y && closest) break;
      }
      return closest ? {element:closest, key:keys.get(closest)} : null;
    }
    const nearest = node.closest(nested);
    const element = nearest && block.contains(nearest) ? nearest : block;
    const route = [];
    for (let child = element; child !== block; child = child.parentElement)
      route.unshift(children(child.parentElement).indexOf(child));
    return {element, key: [keys.get(block), ...route].join('/')};
  }
  function resolve(key) {
    if (key.startsWith('pad/')) return article.querySelector('[data-scratch-key="' + CSS.escape(key.slice(4)) + '"]');
    const [block, ...route] = key.split('/');
    let el = blocks.get(block);
    for (const index of route) {
      if (!el) return null;
      el = children(el)[index];
    }
    return el;
  }
  const rounded = n => Math.round(n * 100000) / 100000;
  const screenPoint = (point, box) => [box.left + point[0] * box.width, box.top + point[1] * box.height];
  // Each mark lives in its paragraph, question or diagram's scroll container.
  // Safari can move it with the page even while JavaScript animation is paused.
  const views = new Map();
  const svgNS = 'http://www.w3.org/2000/svg';
  const hostSelector = 'p,li,h1,h2,h3,h4,h5,h6,td,th,div,section,article,main,figure,fieldset,details,blockquote';
  function removeView(stroke) {
    views.get(stroke)?.layer.remove();
    views.delete(stroke);
  }

  function drawStroke(stroke) {
    const element = resolve(stroke.key);
    const box = element?.getBoundingClientRect();
    const host = element?.closest(hostSelector);
    if (!box?.width || !box.height || !host || !stroke.points.length) {
      removeView(stroke);
      return;
    }
    let view = views.get(stroke);
    if (!view || view.layer.parentElement !== host) {
      removeView(stroke);
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      const layer = document.createElement('span');
      layer.dataset.inkIgnore = '';
      layer.dataset.studyInk = '';
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = 'all:initial;position:absolute;display:block;top:0;left:0;width:1px;height:1px;overflow:visible;z-index:2;pointer-events:none';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', '1');
      svg.setAttribute('height', '1');
      svg.style.cssText = 'display:block;overflow:visible;pointer-events:none';
      layer.attachShadow({mode:'open'}).append(svg);
      host.append(layer);
      view = {layer, svg};
      views.set(stroke, view);
    }

    const origin = view.layer.getBoundingClientRect();
    if (!origin.width || !origin.height) return;
    const offsetX = (box.left - origin.left) / origin.width;
    const offsetY = (box.top - origin.top) / origin.height;
    const w = box.width / origin.width, h = box.height / origin.height;
    const points = stroke.points;
    const last = points[points.length - 1];
    const geometry = [w,h,offsetX,offsetY,points.length,...last].join(',');
    if (geometry === view.geometry) return;
    view.geometry = geometry;
    const position = p => (offsetX + p[0] * w).toFixed(2) + ' ' + (offsetY + p[1] * h).toFixed(2);
    const highlighter = stroke.tool === 'highlight';
    const width = p => highlighter ? 16 * (stroke.highlightStyle ? stroke.thickness : 1)
      : (stroke.thickness || 1) * (1.3 + 3 * p[2]);
    const group = document.createElementNS(svgNS, 'g');
    const color = highlighter && !stroke.highlightStyle ? '#ffc824' : stroke.color;
    group.setAttribute('stroke',color);
    group.setAttribute('stroke-linecap','round');
    group.setAttribute('stroke-linejoin','round');
    group.setAttribute('fill','none');
    if (highlighter) group.setAttribute('opacity','0.38');
    if (points.length === 1) {
      const dot = document.createElementNS(svgNS,'circle');
      dot.setAttribute('cx',offsetX + points[0][0] * w);
      dot.setAttribute('cy',offsetY + points[0][1] * h);
      dot.setAttribute('r',width(points[0]) / 2);
      dot.setAttribute('stroke','none');
      dot.setAttribute('fill',color);
      group.append(dot);
    } else {
      // Combine adjacent samples of the same width into a single SVG path.
      let path = null, pathWidth, commands;
      for (let i = 1; i < points.length; i++) {
        const lineWidth = width(points[i]);
        if (lineWidth !== pathWidth) {
          if (path) path.setAttribute('d',commands.join(' '));
          path = document.createElementNS(svgNS,'path');
          path.setAttribute('stroke-width',lineWidth);
          group.append(path);
          pathWidth = lineWidth;
          commands = ['M' + position(points[i-1])];
        }
        commands.push('L' + position(points[i]));
      }
      path.setAttribute('d',commands.join(' '));
    }
    view.svg.replaceChildren(group);
  }

  let redrawSaved = true;
  function paint() {
    frame = 0;
    if (mode === 'read') return;
    if (redrawSaved) {
      const active = new Set(strokes);
      if (gesture?.stroke) active.add(gesture.stroke);
      for (const stroke of views.keys()) if (!active.has(stroke)) removeView(stroke);
      for (const stroke of strokes) drawStroke(stroke);
      redrawSaved = false;
    }
    if (gesture?.stroke) drawStroke(gesture.stroke);
  }
  function invalidate(full = true) {
    if (full !== false) redrawSaved = true;
    if (mode !== 'read' && !frame) frame = requestAnimationFrame(paint);
  }
  window.addEventListener('resize', invalidate);
  article.addEventListener('load', invalidate, true);
  new ResizeObserver(invalidate).observe(article);
  new MutationObserver(records => {
    const fromLesson = r => r.type !== 'childList' ||
      [...r.addedNodes, ...r.removedNodes].some(node => !node.matches?.('[data-study-ink]'));
    if (records.some(fromLesson)) invalidate();
  }).observe(article, {subtree:true, childList:true, attributes:true, characterData:true});

  function distance(point, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
  }
  function hit(a, b, c, d, radius) {
    const cross = (p, q, r) => (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0]);
    return (cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0) ||
      Math.min(distance(a,c,d), distance(b,c,d), distance(c,a,b), distance(d,a,b)) <= radius;
  }
  function eraseAt(x, y) {
    const end = [x, y], start = gesture.previous || end;
    const remaining = strokes.filter(stroke => {
      const box = resolve(stroke.key)?.getBoundingClientRect();
      if (!box?.width || !box.height) return true;
      let a = screenPoint(stroke.points[0], box);
      const radius = stroke.tool === 'highlight' ? 14 : 9;
      for (const point of stroke.points) {
        const b = screenPoint(point, box);
        if (hit(start, end, a, b, radius)) return false;
        a = b;
      }
      return true;
    });
    if (remaining.length !== strokes.length) strokes = remaining;
    gesture.previous = end;
  }
  function sample(event) {
    if (!gesture.stroke) eraseAt(event.clientX, event.clientY);
    else {
      const box = gesture.element.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const points = gesture.stroke.points;
      const pressure = event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : points[points.length - 1]?.[2] ?? 0.5;
      const p = [rounded((event.clientX - box.left) / box.width), rounded((event.clientY - box.top) / box.height), Math.round(pressure * 100) / 100];
      const last = points[points.length - 1];
      if (last && Math.hypot((p[0]-last[0])*box.width, (p[1]-last[1])*box.height) < 0.18) return;
      if (gesture.stroke.tool === 'line' && points.length === 2) points[1] = p;
      else points.push(p);
    }
    invalidate(!gesture.stroke);
  }
  function finish(cancelled) {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    if (cancelled) strokes = current.before;
    else if (current.stroke?.points.length) strokes = [...strokes, current.stroke];
    if (strokes !== current.before) {
      past.push(current.before);
      if (past.length > 60) past.shift();
      future = [];
      onChange();
    }
    if (current.id != null && article.hasPointerCapture(current.id)) article.releasePointerCapture(current.id);
    invalidate();
  }
  function begin(node, point, id, erase) {
    const target = targetAt(node, point.clientY);
    if (!target) return false;
    const box = target.element.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    gesture = {id, element:target.element, before:strokes, touchId:null,
      stroke:mode === 'eraser' || erase ? null : {key:target.key, tool:mode, color, thickness, highlightStyle:mode === 'highlight', points:[]}};
    sample(point);
    return true;
  }
  article.addEventListener('pointerdown', event => {
    if (mode === 'read' || gesture || event.pointerType === 'touch' || event.target.closest(controls)) return;
    const erase = event.pointerType === 'pen' && (event.button === 5 || (event.buttons & 32));
    if (event.button !== 0 && !erase) return;
    if (!begin(event.target, event, event.pointerId, erase)) return;
    event.preventDefault();
    event.stopPropagation();
    try { article.setPointerCapture(event.pointerId); } catch {}
  }, true);
  article.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId || gesture.touchId !== null) return;
    event.preventDefault();
    event.stopPropagation();
    for (const point of event.getCoalescedEvents?.() || []) sample(point);
    sample(event);
  }, true);
  article.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId || gesture.touchId !== null) return;
    event.preventDefault();
    event.stopPropagation();
    sample(event);
    finish(false);
  }, true);
  for (const name of ['pointercancel','lostpointercapture']) {
    article.addEventListener(name, event => {
      if (gesture?.id === event.pointerId && gesture.touchId === null) finish(false);
    });
  }
  // On iPad the stylus Touch stream can outlive pointer capture. Once it
  // arrives it owns this contact, so both event families never commit twice.
  function stylusInput(event) {
    if (mode === 'read' || event.target.closest(controls)) return;
    const touch = Array.from(event.changedTouches).find(t => t.touchType === 'stylus');
    if (!touch) {
      // Leave ordinary finger swipes to Safari, including momentum scrolling.
      if (gesture && event.cancelable) event.preventDefault();
      return;
    }
    if (event.cancelable) event.preventDefault();
    const point = {clientX:touch.clientX, clientY:touch.clientY, pressure:touch.force, pointerType:'pen'};
    if (event.type === 'touchstart' && gesture?.touchId != null && gesture.touchId !== touch.identifier)
      finish(false);
    if (!gesture) {
      if (event.type !== 'touchstart' && event.type !== 'touchmove') return;
      if (!begin(touch.target || event.target, point, null, false)) return;
    }
    if (gesture.touchId !== null && gesture.touchId !== touch.identifier) return;
    gesture.touchId = touch.identifier;
    if (event.type !== 'touchcancel') sample(point);
    if (event.type === 'touchend' || event.type === 'touchcancel') finish(false);
  }
  for (const name of ['touchstart','touchmove','touchend','touchcancel'])
    article.addEventListener(name, stylusInput, {capture:true, passive:false});
  for (const name of ['click','dragstart','selectstart','contextmenu']) {
    article.addEventListener(name, event => {
      if (mode === 'read' || event.target.closest(controls)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  return {
    flush() { finish(false); },
    locate() {
      const stroke = strokes[strokes.length - 1];
      if (!stroke) return;
      const el = resolve(stroke.key);
      if (!el) return;
      const paper = el.closest('.sx-paper');
      if (paper && el.hidden) paper.querySelector('button').click();
      for (let n = el.parentElement; n && n !== article; n = n.parentElement)
        if (n.tagName === 'DETAILS') n.open = true;
      const b = el.getBoundingClientRect();
      window.scrollBy({top:b.top + b.height * stroke.points[0][1] - innerHeight / 2, behavior:'instant'});
      invalidate();
    },
    setTool(name) {
      finish(false);
      mode = name;
      if (mode === 'read') for (const stroke of views.keys()) removeView(stroke);
      article.style.cursor = mode === 'read' ? '' : 'crosshair';
      invalidate();
    },
    setThickness(value) { thickness = value; },
    setColor(value) { color = value; },
    getHistory() { return {undo:!!past.length, redo:!!future.length}; },
    undo() {
      finish(false);
      if (!past.length) return;
      future.push(strokes);
      strokes = past.pop();
      invalidate();
      onChange();
    },
    redo() {
      finish(false);
      if (!future.length) return;
      past.push(strokes);
      strokes = future.pop();
      invalidate();
      onChange();
    },
    getStrokes() { return strokes; },
    restore(saved) {
      finish(true);
      if (!Array.isArray(saved)) return;
      strokes = saved.filter(s => s && typeof s.key === 'string' && s.key.length < 1024 &&
        ['pen','line','highlight'].includes(s.tool) && typeof s.color === 'string' &&
        Array.isArray(s.points) && s.points.length && s.points.every(p =>
          Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && p[2] >= 0 && p[2] <= 1));
      past = [];
      future = [];
      invalidate();
    }
  };
}
