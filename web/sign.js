// A signature drawn with a finger, pen or mouse. It is kept as lines in a 600 × 200 box, never as a picture.
const W = 600, H = 200;
export function signaturePad(cv, onChange) {
  const strokes = []; let cur = null; const g = cv.getContext('2d');
  const ink = () => getComputedStyle(cv).color;
  const draw = () => { g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); g.clearRect(0, 0, W, H); g.strokeStyle = ink(); g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; for (const s of strokes) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } };
  const size = () => { const r = cv.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; draw(); };
  const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)]; };
  cv.onpointerdown = (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [at(e)]; strokes.push(cur); };
  cv.onpointermove = (e) => { if (!cur) return; const p = at(e), q = cur.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 3) return; cur.push(p); draw(); onChange?.(); };
  cv.onpointerup = cv.onpointercancel = () => { cur = null; onChange?.(); };
  if (window.ResizeObserver) new ResizeObserver(size).observe(cv); size();
  return { strokes: () => strokes, clear: () => { strokes.length = 0; draw(); } };
}
/** Same rule as the server: at least 60 units of line, so a dot does not count. */
export const hasSignature = (pad) => !!pad && pad.strokes().reduce((n, s) => n + s.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0), 0) >= 60;
export const strokesSvg = (list) => `<svg class="cm-sig" viewBox="0 0 ${W} ${H}" role="img" aria-label="Signature">${list.map((s) => `<polyline points="${s.map((p) => `${+p[0]},${+p[1]}`).join(' ')}"/>`).join('')}</svg>`;
