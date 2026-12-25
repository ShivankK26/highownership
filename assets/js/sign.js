// Sign the manifesto: draw a signature or pull one out of a photo, ink it onto
// the page and export a signed poster. Everything stays in this browser.
(() => {
  const KEY = 'highownership.signature';
  const RED = '#ff3b1f', INK = '#0a0a0a', PAPER = '#f3f1ec';
  const PAD_W = 600, PAD_H = 240, PEN = 4;
  const SVG = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);

  const screen = $('sign'), dialog = $('sign-dialog'), pad = $('pad');
  const file = $('sign-file'), message = $('sign-message'), done = $('sign-done');
  let strokes = [];   // [[[x, y], ...], ...] in pad units
  let photo = null;   // { src, w, h }: cleaned-up upload, red on transparent
  let current = null; // stroke being drawn

  /* ---------- shared helpers ---------- */

  const el = (name, attrs) => {
    const node = document.createElementNS(SVG, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  };

  // Smooth a stroke by curving through the midpoints of its points.
  const toPath = (pts) => {
    if (pts.length === 1) return `M${pts[0]}l.01 0`;
    let d = `M${pts[0]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      d += `Q${pts[i]} ${(pts[i][0] + pts[i + 1][0]) / 2},${(pts[i][1] + pts[i + 1][1]) / 2}`;
    }
    return d + `L${pts[pts.length - 1]}`;
  };

  const lengthOf = (pts) =>
    pts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

  // Crop to the ink, but never so tightly that a tiny mark becomes huge.
  const boundsOf = (list) => {
    const xs = list.flat().map((p) => p[0]), ys = list.flat().map((p) => p[1]);
    const x = Math.min(...xs) - PEN, y = Math.min(...ys) - PEN;
    const w = Math.max(...xs) + PEN - x, h = Math.max(...ys) + PEN - y;
    const H = Math.max(h, 90);
    return { x, y: y - (H - h), w: Math.max(w, 160), h: H };
  };

  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

  const dateText = (iso) =>
    new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  /* ---------- the pad ---------- */

  const refresh = () => {
    const empty = !photo && !strokes.length;
    $('sign-submit').disabled = $('sign-clear').disabled = empty;
    pad.classList.toggle('inked', !empty);
  };

  const clearPad = () => {
    strokes = [];
    photo = current = null;
    $('pad-ink').replaceChildren();
    message.textContent = '';
    refresh();
  };

  const pointAt = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(pad.getScreenCTM().inverse());
    const fit = (v, max) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
    return [fit(p.x, PAD_W), fit(p.y, PAD_H)];
  };

  pad.addEventListener('pointerdown', (e) => {
    if (e.button || current) return;
    e.preventDefault();
    if (photo) clearPad();
    message.textContent = '';
    pad.setPointerCapture(e.pointerId);
    current = { id: e.pointerId, pts: [pointAt(e)], path: el('path', {}) };
    current.path.setAttribute('d', toPath(current.pts));
    $('pad-ink').append(current.path);
    strokes.push(current.pts);
    refresh();
  });

  pad.addEventListener('pointermove', (e) => {
    if (!current || e.pointerId !== current.id) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) {
      const p = pointAt(ev), last = current.pts[current.pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 1.5) current.pts.push(p);
    }
    current.path.setAttribute('d', toPath(current.pts));
  });

  const lift = (e) => { if (current && e.pointerId === current.id) current = null; };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);

  /* ---------- photo to ink ---------- */

  // Compare each pixel with the average around it, so shadows and off-white
  // paper drop out and only the pen marks remain.
  const extractInk = async (blob) => {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h), px = image.data, n = w * h;

    let clear = 0;
    for (let i = 0; i < n; i++) if (px[i * 4 + 3] < 128) clear++;
    const alpha = new Float32Array(n);

    if (clear > n * 0.2) {
      // Already cut out: the transparency is the signature.
      for (let i = 0; i < n; i++) alpha[i] = px[i * 4 + 3] / 255;
    } else {
      const lum = new Float32Array(n), W = w + 1, sum = new Float64Array(W * (h + 1));
      for (let i = 0; i < n; i++) lum[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
      for (let y = 0; y < h; y++) {
        for (let x = 0, row = 0; x < w; x++) {
          row += lum[y * w + x];
          sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
        }
      }
      const flip = sum[W * (h + 1) - 1] / n < 90 ? -1 : 1; // light ink on dark paper
      const r = Math.max(12, Math.round(Math.max(w, h) / 14));
      let peak = 0;
      for (let y = 0; y < h; y++) {
        const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
        for (let x = 0; x < w; x++) {
          const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
          const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
          const diff = Math.max(0, (mean - lum[y * w + x]) * flip);
          alpha[y * w + x] = diff;
          if (diff > peak) peak = diff;
        }
      }
      if (peak < 30) return null;
      const lo = Math.max(14, peak * 0.22), hi = Math.max(lo + 8, peak * 0.5);
      for (let i = 0; i < n; i++) alpha[i] = Math.min(1, Math.max(0, (alpha[i] - lo) / (hi - lo)));
    }

    // Crop to rows and columns that hold real ink, not single specks.
    const rows = new Uint32Array(h), cols = new Uint32Array(w);
    let ink = 0;
    for (let i = 0; i < n; i++) if (alpha[i] > 0.5) { ink++; rows[(i / w) | 0]++; cols[i % w]++; }
    if (ink < 40 || ink > n * 0.45) return null;
    const span = (a) => {
      let from = 0, to = a.length - 1;
      while (from < to && a[from] < 2) from++;
      while (to > from && a[to] < 2) to--;
      return [Math.max(0, from - 4), Math.min(a.length, to + 5)];
    };
    const [x0, x1] = span(cols), [y0, y1] = span(rows);
    for (let i = 0; i < n; i++) {
      px[i * 4] = 255; px[i * 4 + 1] = 59; px[i * 4 + 2] = 31;
      px[i * 4 + 3] = Math.round(alpha[i] * 255);
    }
    canvas.width = x1 - x0; canvas.height = y1 - y0;
    ctx.putImageData(image, -x0, -y0);
    return { src: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height };
  };

  $('sign-upload').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const picked = file.files[0];
    file.value = '';
    if (!picked) return;
    message.textContent = 'Reading the ink…';
    try {
      const result = await extractInk(picked);
      if (!result) {
        message.textContent = 'No signature found. Try dark ink on plain paper.';
        return;
      }
      clearPad();
      photo = result;
      $('pad-ink').append(el('image', {
        href: photo.src, x: 50, y: 30, width: PAD_W - 100, height: PAD_H - 80, preserveAspectRatio: 'xMidYMax meet',
      }));
      refresh();
    } catch {
      message.textContent = "That file didn't open. Try a JPG or PNG.";
    }
  });

  /* ---------- the signed page ---------- */

  const read = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return saved && saved.date && (saved.photo || saved.strokes?.length) ? saved : null;
    } catch { return null; }
  };
  const write = (value) => {
    try {
      if (value) localStorage.setItem(KEY, JSON.stringify(value));
      else localStorage.removeItem(KEY);
    } catch { /* private window or full storage: it still shows until reload */ }
  };

  let signed = null;

  const show = (animate) => {
    screen.classList.toggle('signed', !!signed);
    $('sign-open').hidden = !!signed;
    done.hidden = !signed;
    const holder = $('signature');
    holder.replaceChildren();
    if (!signed) return;

    const box = signed.photo ? { x: 0, y: 0, w: signed.photo.w, h: signed.photo.h } : boundsOf(signed.strokes);
    const svg = el('svg', {
      viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`, preserveAspectRatio: 'xMinYMax meet', role: 'img', 'aria-label': 'Your signature',
    });
    if (signed.photo) {
      svg.append(el('image', { href: signed.photo.src, width: box.w, height: box.h }));
      if (animate) svg.classList.add('wipe');
    } else {
      // Replay the strokes in the order they were drawn.
      const total = signed.strokes.reduce((n, s) => n + lengthOf(s), 0) || 1;
      let at = 0.25;
      for (const pts of signed.strokes) {
        const path = el('path', { d: toPath(pts) });
        if (animate && pts.length > 1) {
          const time = Math.max(0.08, (lengthOf(pts) / total) * 1.4);
          path.setAttribute('pathLength', 1);
          path.classList.add('replay');
          path.style.animationDelay = `${at}s`;
          path.style.animationDuration = `${time}s`;
          at += time + 0.06;
        }
        svg.append(path);
      }
    }
    holder.append(svg);
    $('sign-date').textContent = `Signed ${dateText(signed.date)}`;
  };

  $('sign-open').addEventListener('click', () => { clearPad(); dialog.showModal(); });
  $('sign-close').addEventListener('click', () => dialog.close());
  $('sign-clear').addEventListener('click', clearPad);
  $('sign-submit').addEventListener('click', () => {
    signed = { date: new Date().toISOString(), ...(photo ? { photo } : { strokes }) };
    write(signed);
    dialog.close();
    show(true);
    screen.scrollIntoView({ block: 'start' });
    $('sign-save').focus({ preventScroll: true });
  });
  $('sign-remove').addEventListener('click', () => {
    signed = null;
    write(null);
    show(false);
    $('sign-open').focus();
  });

  /* ---------- the poster ---------- */

  const poster = async () => {
    await Promise.all(['900 150px Inter', '400 26px Inter'].map((f) => document.fonts.load(f)));
    const W = 1080, H = 1350, M = 64;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);

    // Letter by letter, since canvas letterSpacing isn't supported everywhere.
    const text = (str, x, y, size, color, weight = 900, track = -0.055) => {
      ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`;
      ctx.fillStyle = color;
      [...str].forEach((c, i) => ctx.fillText(c, x + ctx.measureText(str.slice(0, i + 1)).width - ctx.measureText(c).width + i * track * size, y));
    };
    const small = (str, y, right) => {
      ctx.font = '400 24px Inter, Arial, sans-serif';
      const width = ctx.measureText(str).width + (str.length - 1) * 0.06 * 24;
      text(str, right ? W - M - width : M, y, 24, INK, 400, 0.06);
    };

    small('HIGH OWNERSHIP', 88);
    small('A MANIFESTO', 88, true);
    ['AGENCY', 'STARTS', 'THINGS.', 'OWNERSHIP', 'FINISHES', 'THEM.'].forEach((line, i) =>
      text(line, M - 8, 256 + i * 131, 156, i === 3 ? RED : INK));

    const line = 1216, maxW = 620, maxH = 210;
    if (signed.photo) {
      const { src, w, h } = signed.photo, k = Math.min(maxW / w, maxH / h);
      ctx.drawImage(await loadImage(src), M, line - 8 - h * k, w * k, h * k);
    } else {
      const b = boundsOf(signed.strokes), k = Math.min(maxW / b.w, maxH / b.h);
      ctx.save();
      ctx.translate(M, line - 8 - b.h * k);
      ctx.scale(k, k);
      ctx.translate(-b.x, -b.y);
      ctx.strokeStyle = RED;
      ctx.lineWidth = PEN;
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const pts of signed.strokes) ctx.stroke(new Path2D(toPath(pts)));
      ctx.restore();
    }
    ctx.fillStyle = INK;
    ctx.fillRect(M, line, W - M * 2, 4);
    small(`SIGNED ${dateText(signed.date).toUpperCase()}`, 1272);
    small('HIGHOWNERSHIP.COM', 1272, true);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  };

  // Phones get the share sheet with the image attached; desktops get a download.
  const canShare = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({
    files: [new File([''], 'poster.png', { type: 'image/png' })],
  });
  if (canShare) $('sign-save').textContent = 'Share poster';

  $('sign-save').addEventListener('click', async () => {
    const blob = await poster();
    if (canShare) {
      try {
        await navigator.share({ files: [new File([blob], 'high-ownership.png', { type: 'image/png' })] });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // they closed the sheet
      }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'high-ownership.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  });

  signed = read();
  show(false);
})();
