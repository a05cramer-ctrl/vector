// Intro, 2.4 s: from one point, $PEPE draws as a white arrow, − frog bends it back, + dog sends it on,
// then the blue sum arrow cuts straight to the answer and becomes the V's arrowhead in the nav.
// One deterministic timeline frame(t); any click, key, scroll or touch skips; once per session.
(function () {
  var root = document.documentElement;
  if (!root.classList.contains("intro")) return;
  root.classList.add("intro-on");
  var L = document.getElementById("intro"), M = document.getElementById("imark");
  var END = 2.3, REVEAL = 1.6, t0 = 0, raf = 0, done = false, revealed = false;
  var ease = function (x) { x = Math.min(1, Math.max(0, x)); return 1 - Math.pow(1 - x, 4); };
  var seg = function (t, a, b) { return ease((t - a) / (b - a)); };
  var mix = function (a, b, k) { return a + (b - a) * k; };
  // vectors in svg units (viewBox 1000x600)
  var O = [300, 470], P1 = [520, 170], P2 = [430, 300], P3 = [700, 230];
  var V = [["iv1", O, P1], ["iv2", P1, P2], ["iv3", P2, P3], ["iv4", O, P3]];
  var grid = document.getElementById("iGrid"), g = "";
  for (var x = 50; x < 1000; x += 50) for (var y = 50; y < 600; y += 50) g += '<circle cx="' + x + '" cy="' + y + '" r="1.6"/>';
  grid.innerHTML = g;
  document.getElementById("iOrigin").setAttribute("cx", O[0]); document.getElementById("iOrigin").setAttribute("cy", O[1]);
  function setVec(id, a, b, k, f) {
    var el = document.getElementById(id), ln = el.querySelector("line"), pg = el.querySelector("polygon"), tx = el.querySelector("text");
    var ex = mix(a[0], b[0], k), ey = mix(a[1], b[1], k), dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    var h = 22 * Math.min(1, k * 4), bx = ex - ux * h, by = ey - uy * h;
    ln.setAttribute("x1", a[0]); ln.setAttribute("y1", a[1]); ln.setAttribute("x2", bx); ln.setAttribute("y2", by);
    pg.setAttribute("points", ex + "," + ey + " " + (bx - uy * h * 0.6) + "," + (by + ux * h * 0.6) + " " + (bx + uy * h * 0.6) + "," + (by - ux * h * 0.6));
    el.style.opacity = k > 0.001 ? (f === undefined ? 1 : f) : 0;
    if (tx) { tx.setAttribute("x", mix(a[0], b[0], 0.5) + uy * -26 + 8); tx.setAttribute("y", mix(a[1], b[1], 0.5) - ux * -26); tx.style.opacity = seg(k, 0.5, 1); }
  }
  function frame(t) {
    var fade = 1 - seg(t, 1.4, 1.7);
    setVec("iv1", O, P1, seg(t, 0.1, 0.5), fade);
    setVec("iv2", P1, P2, seg(t, 0.45, 0.8), fade);
    setVec("iv3", P2, P3, seg(t, 0.75, 1.1), fade);
    setVec("iv4", O, P3, seg(t, 1.1, 1.4), 1 - seg(t, 1.5, 1.8));
    document.getElementById("iGrid").style.opacity = fade;
    // the blue arrowhead becomes the logo and flies to the nav slot
    var svg = document.getElementById("introSvg").getBoundingClientRect(), s = Math.min(svg.width / 1000, svg.height / 600);
    var ox = svg.left + (svg.width - 1000 * s) / 2, oy = svg.top + (svg.height - 600 * s) / 2;
    var b = document.getElementById("brandMark").getBoundingClientRect();
    var fly = seg(t, REVEAL - 0.1, END - 0.05), born = seg(t, 1.35, 1.55);
    var w0 = 90, x0 = ox + P3[0] * s - w0 * 0.86, y0 = oy + P3[1] * s - w0 * 0.12;
    var w = mix(w0, b.width, fly);
    M.style.opacity = born; M.style.width = w + "px"; M.style.height = w + "px";
    M.style.transform = "translate(" + mix(x0, b.left, fly).toFixed(1) + "px," + mix(y0, b.top, fly).toFixed(1) + "px)";
    document.getElementById("iOrigin").style.opacity = 1 - seg(t, 1.5, 1.8);
    L.style.background = "rgba(10,10,12," + (1 - seg(t, REVEAL, END)).toFixed(3) + ")";
    if (!revealed && t >= REVEAL) { revealed = true; root.classList.remove("intro"); }
  }
  function finish() {
    if (done) return; done = true; cancelAnimationFrame(raf);
    root.classList.remove("intro", "intro-on");
    try { sessionStorage.setItem("vector_intro", "1"); } catch (e) {}
    ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (e) { removeEventListener(e, finish, true); });
  }
  function tick(now) { if (!t0) t0 = now; var t = (now - t0) / 1000; frame(Math.min(t, END)); if (t >= END) finish(); else raf = requestAnimationFrame(tick); }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (e) { addEventListener(e, finish, true); });
  window.__introFrame = frame;
  frame(0);
  var fonts = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 600); })]) : Promise.resolve();
  fonts.then(function () { if (!/[?&]introfreeze\b/.test(location.search)) raf = requestAnimationFrame(tick); });
})();
