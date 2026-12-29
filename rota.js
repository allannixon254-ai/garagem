// Rota pelo GPS: registra o trajeto, mostra ao vivo e gera a imagem do mapa
document.querySelector('#uso h2').insertAdjacentHTML('beforebegin', `<div class="box">
<b style="font-size:1.3rem">Rota com GPS</b>
<div class="mut">Deixe o app aberto e a tela ligada durante o trajeto. Inicie antes de sair e finalize depois de estacionar.</div>
<div id="rIni"><label>Quem vai<select id="rq"></select></label><label>Veículo<select id="rv"><option value="ranger">Ranger XLT</option><option value="xre">XRE 190</option></select></label>
<button type="button" class="full" id="rGo">Iniciar rota</button></div>
<div id="rOn" hidden><p class="big" id="rKm"></p><canvas id="rMapa" width="900" height="900" style="width:100%"></canvas>
<button type="button" class="full" id="rFim">Finalizar rota</button><button type="button" class="del" id="rX">Cancelar rota</button></div>
<div id="vivos"></div></div>`);
let R = null, watch, trava, ultEnvio = 0;
const tiles = {};
const tile = (u) => tiles[u] || (tiles[u] = new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); setTimeout(() => ok(null), 6000); i.onerror = () => { delete tiles[u]; ok(null); }; i.src = u; }));
const metros = (a, b) => { const k = Math.PI / 180, x = (b[1] - a[1]) * k * Math.cos((a[0] + b[0]) / 2 * k), y = (b[0] - a[0]) * k; return Math.hypot(x, y) * 6371000; };
const enxugar = (p) => { const n = Math.ceil(p.length / 300); return p.filter((_, i) => i % n === 0 || i === p.length - 1); };

async function desenharMapa(c, pts) {
  if (!pts.length) return;
  const x = c.getContext('2d'), W = c.width;
  const proj = (p, z) => [(p[1] + 180) / 360 * 256 * 2 ** z, (1 - Math.asinh(Math.tan(p[0] * Math.PI / 180)) / Math.PI) / 2 * 256 * 2 ** z];
  let z = 17, q, xs, ys;
  do { q = pts.map((p) => proj(p, z)); xs = q.map((a) => a[0]); ys = q.map((a) => a[1]); }
  while (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > W - 120 && --z > 3);
  const ox = (Math.max(...xs) + Math.min(...xs)) / 2 - W / 2, oy = (Math.max(...ys) + Math.min(...ys)) / 2 - W / 2, lista = [];
  for (let i = Math.floor(ox / 256); i <= (ox + W) / 256; i++)
    for (let j = Math.floor(oy / 256); j <= (oy + W) / 256; j++)
      lista.push(tile(`https://tile.openstreetmap.org/${z}/${i}/${j}.png`).then((img) => [img, i * 256 - ox, j * 256 - oy]));
  const prontos = await Promise.all(lista);
  x.fillStyle = '#dde3e8'; x.fillRect(0, 0, W, W);
  prontos.forEach(([img, a, b]) => img && x.drawImage(img, a, b));
  x.strokeStyle = '#ff6a13'; x.lineWidth = 10; x.lineJoin = x.lineCap = 'round'; x.beginPath();
  q.forEach((a, i) => x[i ? 'lineTo' : 'moveTo'](a[0] - ox, a[1] - oy)); x.stroke();
  [[q[0], '#1a7f37'], [q[q.length - 1], '#0b3d91']].forEach(([a, cor]) => { x.fillStyle = cor; x.beginPath(); x.arc(a[0] - ox, a[1] - oy, 14, 0, 7); x.fill(); });
  x.fillStyle = '#fff'; x.fillRect(W - 290, W - 34, 290, 34); x.fillStyle = '#000'; x.font = '22px sans-serif'; x.fillText('© OpenStreetMap', W - 270, W - 10);
}

const vivo = (dado) => fetch('/api/viagens?vivo=1', { method: dado ? 'POST' : 'GET', headers: { 'x-pin': encodeURIComponent(pin), 'Content-Type': 'application/json' }, body: dado && JSON.stringify(dado) }).then((r) => (r.ok ? r.json() : []));

function tela() {
  $('#rIni').hidden = !!R; $('#rOn').hidden = !R;
  if (!R) return;
  $('#rKm').textContent = num(R.km, 2) + ' km';
  desenharMapa($('#rMapa'), R.pts);
}
async function seguir() {
  try { trava = await navigator.wakeLock.request('screen'); } catch (e) {}
  watch = navigator.geolocation.watchPosition((g) => {
    if (!R || g.coords.accuracy > 35) return;
    const p = [+g.coords.latitude.toFixed(5), +g.coords.longitude.toFixed(5)], u = R.pts[R.pts.length - 1];
    if (u) { const d = metros(u, p); if (d < Math.max(10, g.coords.accuracy / 2)) return; R.km += d / 1000; }
    R.pts.push(p); gravar('rota', JSON.stringify(R)); tela();
    if (R.live && Date.now() - ultEnvio > 20000) { ultEnvio = Date.now(); vivo({ quem: R.quem, v: R.v, km: R.km, pts: enxugar(R.pts) }).catch(() => {}); }
  }, (e) => alert(e.code === 1 ? 'Permita a localização nas configurações do navegador.' : 'Sinal de GPS fraco. Ligue a localização do celular.'), { enableHighAccuracy: true, maximumAge: 5000 });
}
function encerrar() {
  navigator.geolocation.clearWatch(watch); if (trava) trava.release();
  if (R.live) vivo({ quem: R.quem, fim: true }).catch(() => {});
  R = null; gravar('rota', ''); tela();
}
$('#rq').innerHTML = $('#vq').innerHTML; $('#rq').value = ler('eu') || '';
$('#rGo').onclick = () => {
  if (!$('#rq').value) return alert('Escolha quem vai.');
  if (!navigator.geolocation) return alert('Este navegador não tem GPS. Abra no Chrome.');
  R = { quem: $('#rq').value, v: $('#rv').value, km: 0, pts: [], ini: agora() };
  R.live = confirm('Compartilhar a localização em tempo real com quem abrir o app?');
  tela(); seguir();
};
$('#rX').onclick = () => confirm('Cancelar a rota sem salvar?') && encerrar();
$('#rFim').onclick = async (e) => {
  if (R.km < 0.05) return confirm('Quase nenhum movimento foi registrado. Descartar?') && encerrar();
  const btn = e.target; btn.disabled = true;
  try {
    const m = R.v === 'xre', km = +R.km.toFixed(2), litros = km / (m ? +cfg.moto : +cfg.cidade);
    const c = document.createElement('canvas'); c.width = c.height = 900;
    await desenharMapa(c, R.pts);
    const img = c.toDataURL('image/jpeg', .75);
    const d = { id: String(Date.now()), tipo: 'uso', gps: true, veic: R.v, quem: R.quem, dataP: R.ini, dataE: agora(), km, litros, custo: Math.round(litros * (m ? cfg.precoM : cfg.preco) * 100) / 100, pago: 0, pneu: km * (m ? cfg.pneuM : cfg.pneu), oleo: km * (m ? cfg.oleoM : cfg.oleo), outros: km * (m ? cfg.outrosM : cfg.outros), fotos: [img] };
    if (await salvar(d)) { encerrar(); await enviarUso({ ...d, nfotos: 1 }, [img]); }
  } finally { btn.disabled = false; }
};
async function verVivos() {
  if (document.hidden || local) return;
  const l = await vivo().catch(() => []);
  $('#vivos').innerHTML = l.map((o, i) => `<p><b>${String(o.quem).replace(/</g, '&lt;')}</b> está na rua: ${num(+o.km, 1)} km.
  <a style="color:var(--blue)" target="_blank" href="https://www.google.com/maps?q=${o.pts.slice(-1)[0].map(Number)}">Ver onde está no Google Maps</a></p><canvas width="900" height="900" style="width:100%"></canvas>`).join('');
  $('#vivos').querySelectorAll('canvas').forEach((c, i) => desenharMapa(c, l[i].pts));
}
setInterval(verVivos, 30000); setTimeout(verVivos, 1500);
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && R) try { trava = await navigator.wakeLock.request('screen'); } catch (e) {}
});
try { R = JSON.parse(ler('rota') || 'null'); } catch (e) {}
if (R) { tela(); seguir(); }
