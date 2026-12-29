(function () {
  'use strict';

  /* ==========================================
   * 0. CSS EMBUTIDO (complementar aos estilos inline dos botões)
   * ========================================== */
  function garantirCss() {
    if (document.getElementById('rab-style-inline')) return;
    const s = document.createElement('style');
    s.id = 'rab-style-inline';
    s.textContent = `
      .rab-wrapper { display:inline-flex !important; align-items:center !important; gap:0 !important; margin:0 0 0 8px !important; vertical-align:middle !important; line-height:0 !important; }
      #rab-wrapper-float {
        display:flex !important; position:fixed !important; left:12px !important; top:50% !important; transform:translateY(-50%) !important;
        flex-direction:column !important; gap:6px !important; z-index:2147483647 !important;
        background:rgba(255,255,255,0.95) !important; padding:6px !important; border-radius:8px !important;
        box-shadow:0 4px 15px rgba(0,0,0,0.2) !important; border:1px solid #ccc !important;
      }
      .rab-btn {
        display:inline-flex !important; align-items:center !important; justify-content:center !important;
        width:36px !important; height:36px !important; min-width:36px !important; min-height:36px !important;
        border-radius:8px !important; background:#fff !important; border:1px solid #d4d4d8 !important;
        cursor:pointer !important; padding:0 !important; margin:0 2px !important; position:relative !important;
        color:#52525b !important; box-sizing:border-box !important;
      }
      .rab-btn:hover { background:#f4f4f5 !important; color:#18181b !important; }
      .rab-btn svg { width:20px !important; height:20px !important; }
      .rab-btn-toggle.rab-on { color:#fff !important; }
      .rab-btn-toggle.rab-on svg { stroke:#fff !important; }
      .rab-btn-borracha.rab-on { background:#d68910 !important; border-color:#b7770d !important; color:#fff !important; }
      .rab-btn-borracha.rab-on svg { stroke:#fff !important; }
      .rab-btn-som.rab-mudo { color:#c0392b !important; }
      .rab-popup {
        position:absolute !important; bottom:calc(100% + 6px) !important; left:50% !important; transform:translateX(-50%) !important;
        background:#fff !important; border:1px solid #ccc !important; border-radius:8px !important; padding:10px !important;
        box-shadow:0 4px 18px rgba(0,0,0,.2) !important; display:none; flex-direction:column !important; gap:8px !important;
        z-index:2147483648 !important; min-width:140px !important; font-family:'Segoe UI',sans-serif !important; font-size:12px !important; color:#333 !important;
        white-space:nowrap !important;
      }
      .rab-wrapper-topo .rab-popup { bottom:auto !important; top:calc(100% + 6px) !important; left:auto !important; right:0 !important; transform:none !important; }
      #rab-wrapper-float .rab-popup { bottom:auto !important; top:0 !important; left:calc(100% + 8px) !important; transform:none !important; }
      .rab-popup.rab-open { display:flex !important; }
      .rab-pop-row { display:flex !important; align-items:center !important; gap:7px !important; }
      .rab-dot { width:20px !important; height:20px !important; border-radius:50% !important; cursor:pointer !important; border:3px solid transparent !important; flex-shrink:0 !important; }
      .rab-dot.rab-sel { border-color:#222 !important; }
      .rab-slider { width:90px !important; }
      .rab-mini-dot {
        width:7px !important; height:7px !important; border-radius:50% !important; position:absolute !important; bottom:3px !important; right:3px !important;
        border:1px solid rgba(0,0,0,.25) !important; pointer-events:none !important;
      }
      #rabisco-canvas { position:absolute !important; top:0 !important; left:0 !important; z-index:2147483640 !important; pointer-events:none !important; }
      body.rab-modo-desenho, body.rab-modo-desenho * {
        cursor:crosshair !important; user-select:none !important; -webkit-user-select:none !important;
      }
      body.rab-modo-borracha, body.rab-modo-borracha * {
        cursor:cell !important; user-select:none !important; -webkit-user-select:none !important;
      }
      body.rab-modo-desenho .rab-btn, body.rab-modo-borracha .rab-btn,
      body.rab-modo-desenho a, body.rab-modo-borracha a,
      body.rab-modo-desenho button, body.rab-modo-borracha button,
      body.rab-modo-desenho input, body.rab-modo-borracha input {
        cursor:pointer !important; user-select:auto !important; -webkit-user-select:auto !important;
      }
      #rab-zona-rolagem {
        display:none; position:fixed !important; top:0 !important; bottom:0 !important; z-index:2147483641 !important; pointer-events:none !important;
        box-sizing:border-box !important; background:rgba(41,128,185,0.15) !important;
        border-left:2px dashed rgba(41,128,185,0.7) !important; border-right:2px dashed rgba(41,128,185,0.7) !important;
      }
    `;
    (document.head || document.documentElement).appendChild(s);
  }
  window.__rabAplicarCss = garantirCss;
  garantirCss();

  /* ==========================================
   * 1. ESTADO GLOBAL E VARIÁVEIS
   * ========================================== */
  let tracos      = [];
  let tracoAtual  = null;
  let historico   = [];
  const MAX_HIST  = 30;

  let isDrawing  = false;
  let isEnabled  = false;
  let isBorracha = false;
  const usarPressao = true;

  /* ==========================================
   * SOM DO RISCO (gravações reais da S Pen via Web Audio, com fallback sintético)
   * ========================================== */
  let somLigado = true;
  try { somLigado = localStorage.getItem('rabisco_som_v1') !== '0'; } catch (e) {}

  const SOM_VEL_REF = 480;
  const SOM_VEL_MIN = 14;
  const SOM_VOLUME = 1.35;

  const SOM_ARQUIVOS = {
    stylus:   ['caneta.mp3'],
    borracha: []
  };

  const SOM_TIMBRES = {
    suave: { hp: 300, lpMin: 1600, lpMax: 3200, rug: 95,  prof: 0.70, vol: 1.2 },
    macio: { hp: 240, lpMin: 1200, lpMax: 2400, rug: 70,  prof: 0.75, vol: 1.4 }
  };
  const SOM_TIMBRE = 'suave';
  const SOM_PERFIS = {
    stylus:   Object.assign({ nome: 'Stylus' }, SOM_TIMBRES[SOM_TIMBRE]),
    borracha: { nome: 'Borracha', hp: 220, lpMin: 1900, lpMax: 1900, rug: 32, prof: 0.60, vol: 1.0 }
  };
  const SOM_ESTILOS = ['stylus'];
  const SOM_VOL_GRAVACAO = 1.75;
  let somPerfil = 'stylus';
  try { const sp = localStorage.getItem('rabisco_som_perfil_v1'); if (sp && SOM_ESTILOS.includes(sp)) somPerfil = sp; } catch (e) {}

  const som = { ctx: null, ganho: null, gPen: null, gBor: null, fontePen: null, fonteBor: null,
                hpPen: null, lpPen: null, hpBor: null, lpBor: null, tex: {}, banco: {}, carregando: {}, sintetico: true,
                ativo: false, apagar: false, vel: 0, dist: 0, t: 0, tEvt: 0, x: 0, y: 0, dxAnt: 0, dyAnt: 0,
                hist: [], ax: 0, ay: 0, sx: 0, sy: 0, sLen: 0, dipT: 0, dipMin: 1, dipAg: 0, fase: 0, m: 0, tM: 0, vAnt: 0, tAnt: 0, boost: 0, alvoAnt: 0, tAtualiza: 0 };

  function somTextura(ctx, nomePerfil) {
    if (som.tex[nomePerfil]) return som.tex[nomePerfil];
    const p = SOM_PERFIS[nomePerfil];
    const sr = ctx.sampleRate, n = Math.floor(sr * 3), xf = Math.floor(sr * 0.08), m = n + xf;
    const buf = ctx.createBuffer(2, n, sr);
    const aRug = Math.exp(-2 * Math.PI * p.rug / sr), aDrift = Math.exp(-2 * Math.PI * 2.5 / sr);
    for (let c = 0; c < 2; c++) {
      const x = new Float32Array(m), env = new Float32Array(m), dr = new Float32Array(m);
      let r = 0, q = 0;
      for (let i = 0; i < m; i++) {
        r = aRug * r + (1 - aRug) * (Math.random() * 2 - 1);
        q = aDrift * q + (1 - aDrift) * (Math.random() * 2 - 1);
        env[i] = r; dr[i] = q;
      }
      let sr2 = 0, sq2 = 0;
      for (let i = 0; i < m; i++) { sr2 += env[i] * env[i]; sq2 += dr[i] * dr[i]; }
      const er = Math.sqrt(sr2 / m) || 1, eq = Math.sqrt(sq2 / m) || 1;
      for (let i = 0; i < m; i++) {
        const rug = Math.max(0.05, 1 + p.prof * 0.55 * (env[i] / er));
        const lenta = Math.max(0.5, 1 + 0.15 * (dr[i] / eq));
        x[i] = (Math.random() * 2 - 1) * rug * lenta;
      }
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) {
        if (i < xf) {
          const t = i / xf;
          d[i] = x[i] * Math.sqrt(t) + x[n + i] * Math.sqrt(1 - t);
        } else d[i] = x[i];
      }
      let e = 0;
      for (let i = 0; i < n; i++) e += d[i] * d[i];
      const f = 0.25 / (Math.sqrt(e / n) || 1);
      for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * f);
    }
    som.tex[nomePerfil] = buf;
    return buf;
  }

  function somFiltros(hp, lp, nomePerfil) {
    const p = SOM_PERFIS[nomePerfil];
    hp.frequency.value = p.hp;
    lp.frequency.value = p.lpMin;
  }

  function somLoop(ctx, b) {
    const sr = b.sampleRate, trim = 1200, xf = Math.floor(sr * 0.1);
    const N = b.length - 2 * trim, L = N - xf;
    if (L < sr * 0.5) return b;
    const out = ctx.createBuffer(b.numberOfChannels, L, sr);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const x = b.getChannelData(c).subarray(trim, trim + N);
      const d = out.getChannelData(c);
      for (let i = 0; i < L; i++) {
        if (i < xf) { const t = i / xf; d[i] = x[i] * Math.sqrt(t) + x[L + i] * Math.sqrt(1 - t); }
        else d[i] = x[i];
      }
    }
    return out;
  }

  const SOM_RMS_ALVO = 0.10;
  function somNormalizar(b) {
    let q = 0, n = 0;
    for (let c = 0; c < b.numberOfChannels; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) q += d[i] * d[i];
      n += d.length;
    }
    const rms = Math.sqrt(q / (n || 1)) || 1e-6;
    const g = Math.min(SOM_RMS_ALVO / rms, 400);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g);
    }
    return b;
  }

  function somCarregarBanco(id) {
    const ctx = som.ctx;
    const arquivos = SOM_ARQUIVOS[id];
    if (!ctx || !arquivos || !arquivos.length || som.banco[id]) return Promise.resolve();
    if (som.carregando[id]) return som.carregando[id];
    const lista = [];
    const tarefas = arquivos.map((arquivo) =>
      fetch('/__rab/som/' + arquivo)
        .then((r) => { if (!r.ok) throw new Error('som ' + r.status); return r.arrayBuffer(); })
        .then((ab) => new Promise((ok, err) => ctx.decodeAudioData(ab, ok, err)))
        .then((b) => { lista.push(somLoop(ctx, somNormalizar(b))); })
        .catch(() => {})
    );
    som.carregando[id] = Promise.all(tarefas).then(() => {
      som.carregando[id] = null;
      if (lista.length) {
        som.banco[id] = lista;
        if (id === 'borracha' && som.gBor) {
          if (som.hpBor) som.hpBor.frequency.value = 250;
          if (som.lpBor) som.lpBor.frequency.value = 4200;
          if (som.ativo && som.apagar) somIniciarFonteBor();
        }
      }
    });
    return som.carregando[id];
  }

  function somIniciarFonteBor() {}
  function somPararFonteBor() {}

  function somSilenciarAgora(suaveSec) {
    if (!som.ctx || !som.ganho) return;
    const t = som.ctx.currentTime;
    try {
      som.ganho.gain.cancelScheduledValues(t);
      som.ganho.gain.setTargetAtTime(0, t, suaveSec || 0.012);
    } catch (e) {}
    som.alvoAnt = 0;
  }

  function somInit() {
    if (som.ctx) return som.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC({ latencyHint: 'interactive' });
      const mix = ctx.createGain(); mix.gain.value = 1;
      const ganho = ctx.createGain(); ganho.gain.value = 0;
      const brilhoGeral = ctx.createBiquadFilter(); brilhoGeral.type = 'highshelf';
      brilhoGeral.frequency.value = 3000; brilhoGeral.gain.value = SOM_BRILHO_DB;
      mix.connect(brilhoGeral); brilhoGeral.connect(ganho); ganho.connect(ctx.destination);
      const camada = () => {
        const g = ctx.createGain(); g.gain.value = 0;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.55;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
        g.connect(hp); hp.connect(lp); lp.connect(mix);
        return { g, hp, lp };
      };
      const pen = camada(), bor = camada();
      somFiltros(bor.hp, bor.lp, 'borracha');
      Object.assign(som, { ctx, ganho, gPen: pen.g, hpPen: pen.hp, lpPen: pen.lp, gBor: bor.g, hpBor: bor.hp, lpBor: bor.lp });
      somCarregarBanco(somPerfil);
      somCarregarBanco('borracha');
    } catch (e) { som.ctx = null; }
    return som.ctx;
  }

  function somIniciarFontePen() {
    const ctx = som.ctx;
    somPararFontePen();
    const banco = som.banco[somPerfil];
    let buf;
    if (banco && banco.length) {
      buf = banco[Math.floor(Math.random() * banco.length)];
      som.sintetico = false;
      som.hpPen.frequency.value = 320;
      som.lpPen.frequency.value = 3000;
    } else {
      buf = somTextura(ctx, somPerfil);
      som.sintetico = true;
      somFiltros(som.hpPen, som.lpPen, somPerfil);
    }
    const f = ctx.createBufferSource();
    const g = ctx.createGain(); g.gain.value = 1;
    f.buffer = buf; f.loop = true;
    f.connect(g); g.connect(som.gPen);
    f.start(0, Math.random() * buf.duration);
    som.fontePen = { f, g };
  }

  function somPararFontePen() {
    const x = som.fontePen;
    if (!x || !som.ctx) return;
    som.fontePen = null;
    const t = som.ctx.currentTime;
    try {
      x.g.gain.cancelScheduledValues(t);
      x.g.gain.setTargetAtTime(0, t, 0.012);
      x.f.stop(t + 0.06);
    } catch (e) {}
  }

  function somComecar(apagar, pressao, x, y) {
    if (!somLigado) return;
    const ctx = somInit();
    if (!ctx) return;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
    som.ativo = true; som.apagar = !!apagar; som.vel = 0; som.dist = 0; som.dxAnt = 0; som.dyAnt = 0;
    som.t = som.tEvt = performance.now(); som.x = x; som.y = y;
    som.hist = [{ t: som.t, x, y }]; som.ax = x; som.ay = y; som.sLen = 0;
    som.dipT = 0; som.dipMin = 1; som.dipAg = 0; som.fase = 0; som.m = 0; som.tM = som.t; som.vAnt = 0; som.tAnt = som.t; som.boost = 0; som.alvoAnt = 0; som.tAtualiza = 0;
    const t = ctx.currentTime;
    somPararFontePen();
    somPararFonteBor();
    somSilenciarAgora(0.005);
    if (!apagar) somIniciarFontePen();
    som.gPen.gain.setTargetAtTime(apagar ? 0 : 1, t, 0.01);
    som.gBor.gain.setTargetAtTime(0, t, 0.01);
  }

  const SOM_TETO = 0.58;
  const SOM_JANELA_MS = 28;
  const SOM_ESQUINA_COS = 0.15;
  const SOM_ESQUINA_MIN = 4;
  const SOM_QUEDA = 0.28;
  const SOM_SURTO = 0.14;
  const SOM_TOM = 1.03;
  const SOM_BRILHO_DB = -1.5;
  const SOM_DIRECAO_TOM = 0.065;
  const SOM_DIRECAO_BRILHO = 0.26;
  const SOM_DIRECAO_VOL = 0.11;
  const SOM_DIRECAO_GRAUS = -45;
  const SOM_DIRECAO_SUAVE_MS = 26;
  const SOM_ALTERNA = 0.025;

  function somTrocarTrecho() {
    const ctx = som.ctx, atual = som.fontePen;
    if (!ctx || !atual || !atual.f.buffer) return;
    const banco = som.banco[somPerfil];
    const buf = (banco && banco.length) ? banco[Math.floor(Math.random() * banco.length)] : atual.f.buffer;
    const t = ctx.currentTime;
    try { atual.g.gain.setTargetAtTime(0.0001, t, 0.012); atual.f.stop(t + 0.08); } catch (e) {}
    const f = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = 0.0001; g.gain.setTargetAtTime(1, t, 0.012);
    f.buffer = buf; f.loop = true;
    try { f.playbackRate.value = atual.f.playbackRate.value; } catch (e) {}
    f.connect(g); g.connect(som.gPen);
    f.start(0, Math.random() * buf.duration);
    som.fontePen = { f, g };
  }

  function somEsquina(cos, agora) {
    const agudez = Math.min(1, (SOM_ESQUINA_COS - cos) / (SOM_ESQUINA_COS + 1));
    som.dipT = agora;
    som.dipAg = agudez;
    som.dipMin = Math.max(0.35, 1 - SOM_QUEDA * 1.15 * agudez);
    som.fase ^= 1;
    if (agudez > 0.45) somTrocarTrecho();
  }

  function somFatorEsquina(agora) {
    if (!som.dipT) return 1;
    const dt = agora - som.dipT, ag = som.dipAg;
    const dipMs = 22 + 16 * ag, subidaMs = 45, voltaMs = 95;
    const pico = 1 + SOM_SURTO * (0.4 + 0.6 * ag);
    if (dt < dipMs) return som.dipMin;
    if (dt < dipMs + subidaMs) {
      const u = (dt - dipMs) / subidaMs;
      return som.dipMin + (pico - som.dipMin) * (u * u * (3 - 2 * u));
    }
    if (dt < dipMs + subidaMs + voltaMs) {
      const u = (dt - dipMs - subidaMs) / voltaMs;
      return pico + (1 - pico) * (u * u * (3 - 2 * u));
    }
    som.dipT = 0;
    return 1;
  }

  function somMover(x, y, pressao) {
    if (!som.ativo || !somLigado || !som.ctx) return;
    if (som.apagar && !som.fonteBor) return;
    const agora = performance.now();

    const movPx = Math.hypot(x - som.x, y - som.y);
    if (movPx < 0.75) {
      if (agora - som.tEvt > 35 && som.alvoAnt > 0) {
        som.vel = 0; som.boost = 0; somSilenciarAgora(0.012);
      }
      return;
    }

    som.x = x; som.y = y; som.tEvt = agora;

    const h = som.hist;
    h.push({ t: agora, x, y });
    while (h.length > 2 && agora - h[0].t > SOM_JANELA_MS) h.shift();

    const dxA = x - som.ax, dyA = y - som.ay, dA = Math.hypot(dxA, dyA);
    if (dA >= SOM_ESQUINA_MIN) {
      if (som.sLen > 0) {
        const cos = (dxA * som.sx + dyA * som.sy) / (dA * som.sLen);
        if (cos < SOM_ESQUINA_COS && !som.apagar) somEsquina(cos, agora);
      }
      som.sx = dxA; som.sy = dyA; som.sLen = dA; som.ax = x; som.ay = y;
    }

    if (agora - som.tAtualiza < 8) return;
    som.tAtualiza = agora;

    let len = 0;
    for (let i = 1; i < h.length; i++) len += Math.hypot(h[i].x - h[i - 1].x, h[i].y - h[i - 1].y);
    const span = h[h.length - 1].t - h[0].t;
    if (span < 6) return;
    const k = Math.max(0.5, Math.min(3, window.innerWidth / (window.screen.width || window.innerWidth)));
    const v = len / span * 1000 / Math.sqrt(k);
    som.vel = v;

    if (v < SOM_VEL_MIN || len < 0.9) {
      som.boost = 0; som.vAnt = v; som.tAnt = agora;
      if (som.alvoAnt > 0) somSilenciarAgora(0.012);
      return;
    }

    som.boost *= 0.90;
    if (agora - som.tAnt >= 20) {
      const a = (v - som.vAnt) / (agora - som.tAnt) * 1000;
      som.boost = Math.max(som.boost, Math.max(0, Math.min(0.22, a / 10000)));
      som.vAnt = v; som.tAnt = agora;
    }

    const vUtil = Math.max(0, v - SOM_VEL_MIN);
    const nv = Math.min(1, vUtil / (SOM_VEL_REF - SOM_VEL_MIN) + som.boost);
    const p = (typeof pressao === 'number' && pressao > 0) ? pressao : 0.5;
    const t = som.ctx.currentTime;

    if (som.apagar) {
      const temGravacaoBor = !!(som.banco['borracha'] && som.banco['borracha'].length);
      const volBor = temGravacaoBor ? SOM_VOL_GRAVACAO : SOM_PERFIS.borracha.vol * 1.1;
      const alvoB = SOM_VOLUME * volBor * Math.pow(nv, 0.85);
      som.ganho.gain.cancelScheduledValues(t);
      som.ganho.gain.setTargetAtTime(Math.min(alvoB, 0.75), t, 0.02);
      som.alvoAnt = alvoB;
      if (som.fonteBor) som.fonteBor.playbackRate.setTargetAtTime(temGravacaoBor ? (SOM_TOM - 0.02 + nv * 0.10) : (0.85 + nv * 0.30), t, 0.12);
      return;
    }

    {
      const h0 = h.length > 3 ? h[h.length - 3] : h[0];
      const h1 = h[h.length - 1];
      const dx = h1.x - h0.x, dy = h1.y - h0.y;
      if (Math.hypot(dx, dy) >= 2.0) {
        const mAlvo = Math.cos(Math.atan2(dy, dx) - SOM_DIRECAO_GRAUS * Math.PI / 180);
        som.m += (mAlvo - som.m) * Math.min(1, 1 - Math.exp(-(agora - som.tM) / SOM_DIRECAO_SUAVE_MS));
      }
      som.tM = agora;
    }
    const mDir = som.m;

    const f = somFatorEsquina(agora);
    const sinal = som.fase ? 1 : -1;
    const tom = (1 + sinal * SOM_ALTERNA) * (1 + SOM_DIRECAO_TOM * mDir);

    const alvo = Math.min(SOM_TETO * Math.pow(nv, 0.75) * (0.75 + 0.5 * p) * f * (1 + SOM_DIRECAO_VOL * mDir), 0.85);
    som.ganho.gain.cancelScheduledValues(t);
    som.ganho.gain.setTargetAtTime(alvo, t, alvo > som.alvoAnt ? 0.012 : 0.022);
    som.alvoAnt = alvo;

    const brilho = (0.90 + 0.12 * Math.min(1.25, f)) * (1 + sinal * SOM_ALTERNA) * (1 + SOM_DIRECAO_BRILHO * mDir);
    if (!som.sintetico && som.fontePen) {
      som.lpPen.frequency.setTargetAtTime((2100 + nv * 1700) * brilho, t, 0.03);
      som.fontePen.f.playbackRate.setTargetAtTime((SOM_TOM + nv * 0.08) * tom, t, 0.04);
    } else if (som.fontePen) {
      const pf = SOM_PERFIS[somPerfil];
      som.lpPen.frequency.setTargetAtTime((pf.lpMin + nv * (pf.lpMax - pf.lpMin)) * brilho, t, 0.03);
      som.fontePen.f.playbackRate.setTargetAtTime((SOM_TOM + nv * 0.10) * tom, t, 0.04);
    }
  }

  function somParar() {
    if (!som.ctx) return;
    som.ativo = false; som.vel = 0; som.dxAnt = 0; som.dyAnt = 0;
    somSilenciarAgora(0.012);
    somPararFontePen();
    somPararFonteBor();
  }

  let somOcioso = 0;
  setInterval(() => {
    if (!som.ctx) return;
    if (som.ativo && performance.now() - som.tEvt > 35) {
      if (som.alvoAnt > 0 || som.vel > 0) {
        som.vel = 0; som.boost = 0; somSilenciarAgora(0.010);
      }
    }
    if (!som.ativo) {
      somOcioso += 20;
      if (somOcioso > 4000 && som.ctx.state === 'running') { try { som.ctx.suspend(); } catch (e) {} somOcioso = 0; }
    } else somOcioso = 0;
  }, 20);

  let color      = '#e74c3c';
  let lineWidth  = 4;
  let saveTimer  = null;

  let ctx        = null;
  let canvas     = null;

  let ancora     = null;
  let ancoraTopo = 0;
  let ultimoPontoDesenhado = 0;
  let lastFloatLeft = '';

  const elTraco = new WeakMap();
  const ocultos = new WeakSet();
  let ancoraElTraco = null;
  let verifTimer = null;

  let escala   = 1;
  let janelaY  = 0;
  let janelaH  = 0;
  let janelaW  = 0;
  let paginaH  = 0;

  let ultimoToque = 0;
  let touchIdDesenho = null;
  let touchInicio = null;
  let penId = null;
  let penInicio = null;
  let gestoDeCaneta = false;
  let respTimer = null;
  let geracaoSalvamento = 0;

  const cfg = { dedoDesenha: false, lado: 'direita', largura: 20 };

  // Configurações do menu (engrenagem) - ficam salvas no aparelho
  const CONF_KEY = 'rabisco_cfg_v1';
  const conf = { barraLateral: false, circulo: true, avisosCirculo: false };
  try { Object.assign(conf, JSON.parse(localStorage.getItem(CONF_KEY) || '{}')); } catch (e) {}
  function salvarConf() { try { localStorage.setItem(CONF_KEY, JSON.stringify(conf)); } catch (e) {} }
  const SAVE_DELAY = 900;

  // --- Específico do VerdeQ ---
  const ANCORA_SELECTORS = ['main', '[role="main"]', 'article', 'body'];
  const APAGAR_SALVO_AO_TROCAR = true;
  const FLOAT_FOLGA = 12;
  const BAIXA_LATENCIA = false;
  const PERSISTIR_RISCOS = false; // false = riscos nunca ficam salvos (somem ao trocar/voltar/recarregar)
  const CIRCULO_MAX_PX = 140; // círculo maior que isso não conta (evita circular o retângulo todo)
  const ATRASO_RESPONDER_MS = 900; // tempo para cancelar tocando no aviso

  function chave(id) { return 'rabisco_vq_v1_' + id; }
  function storageKey() { return chave(questaoIdAtual || getQuestaoId() || 'sem-id'); }

  /* ==========================================
   * 2. MOTOR DO CANVAS E REDESENHO
   * ========================================== */
  function encontrarAncora() {
    for (const sel of ANCORA_SELECTORS) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return document.body;
  }

  function getAncoraTop() {
    if (!ancora) return 0;
    let top = 0, el = ancora;
    while (el) { top += el.offsetTop || 0; el = el.offsetParent; }
    return top;
  }

  function medirPaginaH() {
    const antes = canvas ? canvas.style.display : '';
    if (canvas) canvas.style.display = 'none';
    const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, window.innerHeight || 0);
    if (canvas) canvas.style.display = antes;
    return h;
  }

  function limparCanvas() {
    if (!ctx || !canvas) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function posicionarJanela(forcar) {
    if (!canvas || !ctx) return false;
    const vh = Math.max(window.innerHeight || 0, document.documentElement.clientHeight || 0) || 800;
    const novaEscala = Math.min(window.devicePixelRatio || 1, 2);
    const w  = document.documentElement.clientWidth || window.innerWidth;
    const alvoH = Math.round(Math.max(vh * 1.5, Math.min(Math.max(paginaH, vh), vh * 2.4, 4096 / novaEscala)));
    const margem = (alvoH - vh) / 2;
    const sy = window.scrollY;
    const precisa = forcar || novaEscala !== escala || w !== janelaW || alvoH !== janelaH ||
      (janelaY > 0 && sy < janelaY + margem * 0.5) ||
      (janelaY + janelaH < paginaH - 1 && sy + vh > janelaY + janelaH - margem * 0.5);
    if (!precisa) return false;

    escala = novaEscala; janelaW = w; janelaH = alvoH;
    janelaY = Math.max(0, Math.min(Math.round(sy - margem), paginaH - alvoH));

    canvas.style.top    = janelaY + 'px';
    canvas.style.width  = w + 'px';
    canvas.style.height = alvoH + 'px';
    const pw = Math.round(w * escala), ph = Math.round(alvoH * escala);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    ctx.setTransform(escala, 0, 0, escala, 0, -janelaY * escala);
    return true;
  }

  function criarCanvas() {
    if (document.getElementById('rabisco-canvas')) return;
    canvas = document.createElement('canvas');
    canvas.id = 'rabisco-canvas';
    canvas.style.cssText = 'position:absolute;top:0;left:0;z-index:2147483640;pointer-events:none;';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d', BAIXA_LATENCIA ? { alpha: true, desynchronized: true } : { alpha: true });
    paginaH = medirPaginaH();
    posicionarJanela(true);
  }

  function garantirCanvas() {
    if (!canvas || !ctx) { criarCanvas(); return; }
    if (!canvas.isConnected && document.body) {
      document.body.appendChild(canvas);
      paginaH = medirPaginaH();
      posicionarJanela(true);
      redesenharTudo();
    }
  }

  function caminhoDe(el) {
    const partes = [];
    while (el && el !== document.body) {
      const pai = el.parentElement;
      if (!pai) return null;
      const i = Array.prototype.indexOf.call(pai.children, el) + 1;
      partes.unshift(el.tagName.toLowerCase() + ':nth-child(' + i + ')');
      el = pai;
    }
    return el === document.body && partes.length ? partes.join(' > ') : null;
  }

  function posEl(el) {
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, left: r.left + window.scrollX, vis: r.width > 0 && r.height > 0 };
  }

  function ehElementoUtil(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup')) return false;
    const d = getComputedStyle(el).display;
    if (d === 'none' || d === 'contents' || d.indexOf('inline') === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function blocoUtilEm(vx, vy, larguraTela) {
    let el = null;
    try { el = document.elementFromPoint(vx, vy); } catch (e) {}
    while (el && !ehElementoUtil(el)) {
      if (el === document.body || el === document.documentElement) return null;
      el = el.parentElement;
    }
    if (!el || el.tagName === 'MAIN') return null;
    const r = el.getBoundingClientRect();
    // Ignora containers largos demais (fundo da página / wrapper que engloba tudo)
    if (r.width > larguraTela * 0.85) return null;
    return el;
  }

  function escolherAncora(x, y, pontos) {
    const larguraTela = document.documentElement.clientWidth || window.innerWidth;

    // 1. Tenta o ponto exato onde o risco começou
    let el = blocoUtilEm(x - window.scrollX, y - window.scrollY, larguraTela);
    if (el) return el;

    // 2. Se começou na margem, percorre alguns pontos do próprio risco até entrar no card
    if (pontos && pontos.length > 1) {
      const passo = Math.max(1, Math.floor(pontos.length / 8));
      for (let i = 1; i < pontos.length; i += passo) {
        el = blocoUtilEm(pontos[i].x - window.scrollX, pontos[i].y - window.scrollY, larguraTela);
        if (el) return el;
      }
    }

    // 3. Se o risco inteiro ficou na margem, ancora no botão "Responder" (que sempre desce junto com a questão)
    const btnResp = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Responder');
    if (btnResp && ehElementoUtil(btnResp)) return btnResp;

    return null;
  }

  function resolverEl(t) {
    let el = elTraco.get(t);
    if (el && el.isConnected) return el;
    el = null;
    if (t.a && t.a.p) { try { el = document.querySelector('body > ' + t.a.p); } catch (e) {} }
    if (el) elTraco.set(t, el);
    return el;
  }

  function alinharTracos() {
    let mudou = false;
    const cache = new Map();
    for (const t of tracos) {
      if (!t.a) continue;
      const el = resolverEl(t);
      let pos = el ? cache.get(el) : null;
      if (el && !pos) { pos = posEl(el); cache.set(el, pos); }
      if (!el || !pos.vis) {
        if (!ocultos.has(t)) { ocultos.add(t); mudou = true; }
        continue;
      }
      if (ocultos.has(t)) { ocultos.delete(t); mudou = true; }
      const dx = pos.left - t.a.l, dy = pos.top - t.a.t;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        for (const p of t.points) { p.x += dx; p.y += dy; }
        t.a.l = pos.left; t.a.t = pos.top;
        mudou = true;
      }
    }
    return mudou;
  }

  function ajustarERedesenhar() {
    if (!canvas || !ctx || isDrawing) return;
    let mudou = false;
    const novoTop = getAncoraTop();
    const delta   = novoTop - ancoraTopo;
    if (Math.abs(delta) > 1) {
      for (const t of tracos) {
        if (t.a) continue;
        for (const p of t.points) { p.y += delta; }
        mudou = true;
      }
      ancoraTopo = novoTop;
    }
    if (alinharTracos()) mudou = true;
    paginaH = medirPaginaH();
    const reposicionou = posicionarJanela(false);
    if (mudou || reposicionou) redesenharTudo();
    if (mudou) agendarSalvamento();
  }

  function agendarVerificacao(ms) {
    if (verifTimer) return;
    verifTimer = setTimeout(() => { verifTimer = null; ajustarERedesenhar(); }, ms);
  }

  function configurarEstiloCtx(traco) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (traco.eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth   = traco.width * 5;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = traco.color;
      ctx.lineWidth   = traco.width;
    }
  }

  function larguraSegmento(t, a, b) {
    if (!t.pr || t.eraser || a.p === undefined || b.p === undefined) return t.width;
    const f = 0.35 + 1.25 * ((a.p + b.p) / 2);
    return t.width * Math.max(0.3, Math.min(1.8, f));
  }

  function tracarPontos(t, i0) {
    const pts = t.points;
    if (t.pr && !t.eraser) {
      for (let i = i0 + 1; i < pts.length; i++) {
        ctx.lineWidth = larguraSegmento(t, pts[i - 1], pts[i]);
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[i0].x, pts[i0].y);
    for (let i = i0 + 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  let snapshotSalvoBorrachaGesto = false;

  function distanciaPontoSegmento(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function apagarPorTraco(x, y) {
    if (!tracos.length) return false;
    const raioHit = Math.max(16, lineWidth * 2.5);
    const removidos = [];
    for (let i = tracos.length - 1; i >= 0; i--) {
      const t = tracos[i];
      if (ocultos.has(t) || t.eraser) continue;
      const pts = t.points;
      let colidiu = false;
      const tol = raioHit + (t.width / 2);
      for (let j = 1; j < pts.length; j++) {
        if (distanciaPontoSegmento(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= tol) {
          colidiu = true; break;
        }
      }
      if (colidiu) removidos.push(i);
    }
    if (removidos.length > 0) {
      if (!snapshotSalvoBorrachaGesto) { salvarSnapshot(); snapshotSalvoBorrachaGesto = true; }
      for (const idx of removidos) tracos.splice(idx, 1);
      redesenharTudo();
      agendarSalvamento();
      return true;
    }
    return false;
  }

  function redesenharTudo() {
    if (!ctx) return;
    limparCanvas();
    const topo = janelaY - 60, base = janelaY + janelaH + 60;
    for (const t of tracos) {
      if (t.points.length < 2 || ocultos.has(t)) continue;
      let minY = Infinity, maxY = -Infinity;
      for (const p of t.points) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
      if (maxY < topo || minY > base) continue;
      ctx.save();
      configurarEstiloCtx(t);
      tracarPontos(t, 0);
      ctx.restore();
    }
  }

  function processarDesenhoPendente() {
    if (!tracoAtual || ultimoPontoDesenhado >= tracoAtual.points.length - 1) return;
    ctx.save();
    configurarEstiloCtx(tracoAtual);
    tracarPontos(tracoAtual, ultimoPontoDesenhado);
    ctx.restore();
    ultimoPontoDesenhado = tracoAtual.points.length - 1;
  }

  /* ==========================================
   * 3. LISTENERS DE EVENTOS
   * ========================================== */
  function isUIElement(e) {
    return e.target.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup, #rab-toast, #rab-modal, button, a, input, select, textarea, [role="button"]') !== null;
  }

  function isUIToque(e) {
    return e.target.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup, #rab-toast, #rab-modal, input, select, textarea') !== null;
  }

  let ancoraPend = null;
  function resolverAncoraPendente() {
    const p = ancoraPend;
    if (!p) return;
    ancoraPend = null;
    const el = escolherAncora(p.x, p.y, p.t.points);
    const caminho = el ? caminhoDe(el) : null;
    if (!caminho) return;
    const pos = posEl(el);
    p.t.a = { p: caminho, t: pos.top, l: pos.left };
    if (tracoAtual === p.t) ancoraElTraco = el;
    else if (el.isConnected) elTraco.set(p.t, el);
  }

  function pressaoValida(p) { return (typeof p === 'number' && p > 0 && p <= 1) ? p : undefined; }

  function iniciarTraco(x, y, apagar, pressao) {
    garantirCanvas();
    if (!paginaH) paginaH = medirPaginaH();
    if (posicionarJanela(false)) redesenharTudo();
    isDrawing = true;
    ultimoPontoDesenhado = 0;
    const borracha = isBorracha || !!apagar;
    snapshotSalvoBorrachaGesto = false;

    if (borracha) {
      tracoAtual = null;
      apagarPorTraco(x, y);
      redesenharTudo();
      return;
    }

    tracoAtual = { color, width: lineWidth, eraser: false, points: [{ x, y, p: pressaoValida(pressao) }] };
    if (usarPressao) tracoAtual.pr = 1;
    ancoraElTraco = null;
    ancoraPend = { t: tracoAtual, x, y };
    setTimeout(resolverAncoraPendente, 0);
  }

  function adicionarPontoTraco(x, y, pressao) {
    if (!isDrawing || !isEnabled) return;
    const borracha = isBorracha || (tracoAtual && tracoAtual.eraser);
    if (borracha || !tracoAtual) {
      apagarPorTraco(x, y);
      redesenharTudo();
      return;
    }
    const ult = tracoAtual.points[tracoAtual.points.length - 1];
    if (Math.abs(x - ult.x) + Math.abs(y - ult.y) < 1) return;
    const p = pressaoValida(pressao);
    const ps = p === undefined ? ult.p : (ult.p === undefined ? p : ult.p * 0.6 + p * 0.4);
    tracoAtual.points.push({ x, y, p: ps });
  }

  function finalizarTraco() {
    somParar();
    snapshotSalvoBorrachaGesto = false;
    if (!isDrawing) return;
    isDrawing = false;
    let tracoFinal = null;
    if (tracoAtual && !tracoAtual.eraser) {
      resolverAncoraPendente();
      if (tracoAtual.points.length > 1) {
        salvarSnapshot();
        if (tracoAtual.a && ancoraElTraco && ancoraElTraco.isConnected) {
          const pos = posEl(ancoraElTraco);
          tracoAtual.a.t = pos.top; tracoAtual.a.l = pos.left;
          elTraco.set(tracoAtual, ancoraElTraco);
        }
        tracos.push(tracoAtual);
        tracoFinal = tracoAtual;
      }
    }
    tracoAtual = null;
    ancoraElTraco = null;
    redesenharTudo();
    agendarSalvamento();
    if (tracoFinal && conf.circulo && !isBorracha) {
      if (gestoDeCaneta) tentarResponderPorCirculo(tracoFinal);
      else if (conf.avisosCirculo && tracoFinal.points.length >= 8) avisoDebug('gesto sem caneta (pointer)');
    }
  }

  /* ---------- Responder circulando a letra ---------- */
  function pontoNoPoligono(px, py, pts) {
    let dentro = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) dentro = !dentro;
    }
    return dentro;
  }

  function mostrarAviso(texto, onCancelar) {
    let t = document.getElementById('rab-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'rab-toast';
      t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:rgba(24,24,27,.92);color:#fff;font:600 14px/1.2 sans-serif;padding:12px 18px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.35);cursor:pointer;';
      document.body.appendChild(t);
    }
    t.textContent = texto;
    t.onclick = (ev) => { ev.stopPropagation(); onCancelar(); };
  }

  function esconderAviso() {
    const t = document.getElementById('rab-toast');
    if (t) t.remove();
  }

  let dbgToastTimer = null;
  function avisoDebug(msg) {
    if (!conf.avisosCirculo) return;
    mostrarAviso('Círculo: ' + msg, () => esconderAviso());
    clearTimeout(dbgToastTimer);
    dbgToastTimer = setTimeout(esconderAviso, 2500);
  }

  function marcarAlternativa(btn) {
    btn.click();
    if (btn.getAttribute('aria-pressed') === 'true') return;
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((tipo) => {
      const r = btn.getBoundingClientRect();
      const Ev = tipo.indexOf('pointer') === 0 && window.PointerEvent ? PointerEvent : MouseEvent;
      btn.dispatchEvent(new Ev(tipo, { bubbles: true, cancelable: true, view: window,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    });
  }

  function alternativasDaQuestao(q) {
    const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const fora = '.rab-wrapper, #rab-wrapper-float, .rab-popup, #rab-modal, #resultado, .acoes-questao, .q-ferr, #painel-fav, .riscar';
    // 1) estrutura conhecida: .alt[data-letra]
    let lista = Array.from(q.querySelectorAll('.alt[data-letra]')).map((alt) => ({
      rot: alt.getAttribute('data-letra'),
      el: alt.querySelector('.letra') || alt.querySelector('.escolher') || alt,
      btn: alt.querySelector('.escolher') || alt.querySelector('button[aria-pressed]') || alt.querySelector('button, input')
    })).filter((x) => x.btn && visivel(x.el));
    if (lista.length) return lista;

    // 2) outros formatos (ex.: Certo/Errado): botões marcáveis ou cujo texto é C, E, Certo, Errado
    const vistos = new Set();
    const add = (btn, rot) => {
      if (!btn || vistos.has(btn) || btn.closest(fora) || !visivel(btn)) return;
      vistos.add(btn);
      lista.push({ rot: rot || (btn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12), el: btn.querySelector('.letra') || btn, btn });
    };
    q.querySelectorAll('button[aria-pressed], [role="radio"], input[type="radio"], [data-letra], [data-val], [data-valor], [data-resposta]').forEach((b) => {
      add(b.closest('button, [role="radio"], label') || b, b.getAttribute('data-letra') || b.getAttribute('data-val') || b.getAttribute('data-valor') || b.getAttribute('data-resposta'));
    });
    if (lista.length < 2) {
      lista = []; vistos.clear();
      q.querySelectorAll('button, [role="button"], label, li, div, span').forEach((el) => {
        if (el.children.length > 3) return;
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^(c|e|certo|errado|c certo|e errado|ccerto|eerrado)$/i.test(t)) add(el.closest('button, [role="button"], label') || el);
      });
    }
    return (lista.length >= 2 && lista.length <= 6) ? lista : [];
  }

  function estruturaDaQuestao() {
    const qOrig = document.getElementById('questao');
    const q = qOrig || document.querySelector('main') || document.body;
    const alts = qOrig ? alternativasDaQuestao(qOrig) : [];
    const clone = q.cloneNode(true);
    clone.querySelectorAll('.rab-wrapper, #rab-wrapper-float, .rab-popup, #rab-modal, #rab-toast, script, style, #painel-fav').forEach((n) => n.remove());
    clone.querySelectorAll('svg').forEach((n) => n.replaceWith(document.createTextNode('[svg]')));
    clone.querySelectorAll('.enunciado').forEach((n) => { n.textContent = '[enunciado]'; });
    const tw = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    const nos = [];
    while (tw.nextNode()) nos.push(tw.currentNode);
    nos.forEach((n) => { const t = n.nodeValue.replace(/\s+/g, ' '); n.nodeValue = t.length > 60 ? t.slice(0, 60) + '…' : t; });
    let html = clone.outerHTML.replace(/>\s+</g, '><');
    if (html.length > 14000) html = html.slice(0, 14000) + '…[cortado]';
    const cab = '<!-- #questao: ' + (qOrig ? 'sim' : 'NAO') + ' | #responder: ' + (document.getElementById('responder') ? 'sim' : 'NAO') +
      ' | alternativas detectadas: ' + (alts.length ? alts.map((a) => a.rot).join(',') : 'NENHUMA') + ' -->\n';
    return cab + html;
  }

  function abrirModalTexto(titulo, texto) {
    const antigo = document.getElementById('rab-modal');
    if (antigo) antigo.remove();
    const m = document.createElement('div');
    m.id = 'rab-modal';
    m.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#fff;color:#111;border-radius:12px;padding:14px;width:min(720px,100%);max-height:92vh;display:flex;flex-direction:column;gap:10px;font:14px sans-serif;box-sizing:border-box;';
    const h = document.createElement('div');
    h.textContent = titulo;
    h.style.cssText = 'font-weight:700;';
    const ta = document.createElement('textarea');
    ta.id = 'rab-modal-ta';
    ta.readOnly = true;
    ta.value = texto;
    ta.style.cssText = 'width:100%;height:50vh;font:12px monospace;box-sizing:border-box;user-select:text !important;-webkit-user-select:text !important;cursor:text !important;';
    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
    const estiloBtn = 'padding:10px 16px;border:1px solid #d4d4d8;border-radius:8px;background:#f4f4f5;color:#111;cursor:pointer;font:600 14px sans-serif;';
    const bCopiar = document.createElement('button');
    bCopiar.type = 'button';
    bCopiar.textContent = 'Copiar tudo';
    bCopiar.style.cssText = estiloBtn;
    const bFechar = document.createElement('button');
    bFechar.type = 'button';
    bFechar.textContent = 'Fechar';
    bFechar.style.cssText = estiloBtn;
    const msg = document.createElement('span');
    msg.style.cssText = 'font-size:12px;color:#52525b;';
    bCopiar.addEventListener('click', () => {
      ta.focus(); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      if (ok) { msg.textContent = 'Copiado! Cole no chat.'; return; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(() => { msg.textContent = 'Copiado! Cole no chat.'; },
          () => { msg.textContent = 'Não deu para copiar sozinho: segure no texto, selecione tudo e copie.'; });
      } else msg.textContent = 'Não deu para copiar sozinho: segure no texto, selecione tudo e copie.';
    });
    bFechar.addEventListener('click', () => m.remove());
    linha.appendChild(bCopiar); linha.appendChild(bFechar); linha.appendChild(msg);
    box.appendChild(h); box.appendChild(ta); box.appendChild(linha);
    m.appendChild(box);
    document.body.appendChild(m);
  }

  function tentarResponderPorCirculo(t) {
    const pts = t.points;
    if (pts.length < 6) { if (pts.length >= 3) avisoDebug('poucos pontos (' + pts.length + ')'); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const w = maxX - minX, h = maxY - minY, m = Math.max(w, h);
    if (m < 14) { avisoDebug('muito pequeno (' + Math.round(m) + 'px)'); return; }
    if (m > CIRCULO_MAX_PX) { avisoDebug('grande demais (' + Math.round(m) + 'px) - circule só a letra'); return; }
    const p0 = pts[0], pn = pts[pts.length - 1];
    const dFecha = Math.hypot(pn.x - p0.x, pn.y - p0.y);
    let a2 = 0, cx = 0, cy = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a2 += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length; cy /= pts.length;
    const areaRel = (Math.abs(a2) / 2) / (w * h || 1);
    // curvatura total: um círculo "gira" ~360° mesmo feito rápido, torto ou sem fechar direito
    let giro = 0, ant = null, ult = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - ult.x, dy = pts[i].y - ult.y;
      if (Math.hypot(dx, dy) < 2.5) continue;
      if (ant) giro += Math.atan2(ant.x * dy - ant.y * dx, ant.x * dx + ant.y * dy);
      ant = { x: dx, y: dy }; ult = pts[i];
    }
    const giroGraus = Math.abs(giro) * 180 / Math.PI;
    const fechado = dFecha <= m * 0.65 && areaRel >= 0.15;
    const girou = giroGraus >= 220 && areaRel >= 0.1;
    if (!fechado && !girou) {
      avisoDebug('não parece círculo (fecha ' + Math.round(dFecha) + '/' + Math.round(m) + 'px, giro ' + Math.round(giroGraus) + '°, área ' + areaRel.toFixed(2) + ')');
      return;
    }

    const q = document.getElementById('questao');
    const resp = document.getElementById('responder');
    const res = document.getElementById('resultado');
    if (!q) { avisoDebug('#questao não achado'); return; }
    if (!resp) { avisoDebug('#responder não achado'); return; }
    if (res && !res.classList.contains('oculto') && res.children.length) { avisoDebug('questão já respondida'); return; }

    const alts = alternativasDaQuestao(q);
    if (!alts.length) { avisoDebug('não achei as alternativas (menu ⚙ > Copiar estrutura)'); return; }
    const centro = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY }; };

    // só vale circular a LETRA: o centro dela precisa estar dentro do círculo
    // e o círculo precisa estar centrado nela (não em volta do retângulo todo)
    const distC = (a) => { const c = centro(a.el); return Math.hypot(c.x - cx, c.y - cy); };
    let cand = alts.filter((a) => {
      const c = centro(a.el);
      const dc = Math.hypot(c.x - cx, c.y - cy);
      return dc <= m * 0.5 && (pontoNoPoligono(c.x, c.y, pts) || dc <= m * 0.3);
    });
    if (!cand.length) { avisoDebug('nenhuma letra dentro do círculo (alternativas: ' + alts.map((a) => a.rot).join(',') + ')'); return; }
    if (cand.length > 1) cand.sort((a, b) => distC(a) - distC(b));

    const letra = cand[0].rot, btn = cand[0].btn;
    const idQ = questaoIdAtual;

    clearTimeout(respTimer);
    marcarAlternativa(btn);
    mostrarAviso('Marcando ' + letra + '… toque aqui para cancelar', () => {
      clearTimeout(respTimer);
      esconderAviso();
    });
    respTimer = setTimeout(() => {
      esconderAviso();
      if (idQ !== questaoIdAtual) return;                             // trocou de questão
      const r = document.getElementById('responder');
      if (!r) return;
      if (r.disabled) { avisoDebug('botão Responder continua desativado'); return; }
      r.click();
    }, ATRASO_RESPONDER_MS);
  }

  function mouseDeCaneta() {
    return penId !== null || (ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 700);
  }

  document.addEventListener('mousedown', (e) => {
    if (!isEnabled || isUIElement(e) || Date.now() - ultimoToque < 700 || mouseDeCaneta()) return;
    e.preventDefault();
    iniciarTraco(e.pageX, e.pageY);
  });

  document.addEventListener('mousemove', (e) => {
    if (isEnabled && isDrawing && penId === null) {
      e.preventDefault();
      adicionarPontoTraco(e.pageX, e.pageY);
      processarDesenhoPendente();
    }
  });

  document.addEventListener('mouseup', () => { if (penId === null) finalizarTraco(); });
  document.addEventListener('selectstart', (e) => {
    const alvo = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    if (isEnabled && !(alvo && alvo.closest && alvo.closest('#rab-modal'))) e.preventDefault();
  });

  const penRecente = () => ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 800;
  document.addEventListener('mousedown', (e) => {
    if (isEnabled && penRecente() && !isUIToque(e)) e.preventDefault();
  }, true);
  document.addEventListener('dragstart', (e) => { if (isEnabled && penRecente()) e.preventDefault(); }, true);
  document.addEventListener('selectionchange', () => {
    if (isEnabled && (penId !== null || penRecente()) && !(document.activeElement && document.activeElement.id === 'rab-modal-ta')) {
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    }
  });

  function naZonaRolagem(x) {
    const w = document.documentElement.clientWidth || window.innerWidth, larg = w * cfg.largura / 100;
    return cfg.lado === 'esquerda' ? x <= larg : x >= w - larg;
  }

  let ultimoPonteiro = { tipo: '', t: 0 };

  document.addEventListener('pointerdown', (e) => {
    ultimoPonteiro = { tipo: e.pointerType, t: Date.now() };
    if (e.pointerType !== 'pen') return;
    if (!isEnabled || isDrawing || isUIToque(e)) return;
    if (cfg.dedoDesenha && naZonaRolagem(e.clientX)) return;
    e.preventDefault();
    penId = e.pointerId;
    penInicio = { t: Date.now(), x: e.clientX, y: e.clientY };
    iniciarTraco(e.pageX, e.pageY, false, e.pressure);
    somComecar(isBorracha, e.pressure, e.pageX, e.pageY);
  }, true);

  let ultimoRaw = 0;
  function moverCaneta(e) {
    ultimoPonteiro.t = Date.now();
    if (penId === null || e.pointerId !== penId || !isDrawing) return false;
    const lista = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (lista.length) lista.forEach((c) => adicionarPontoTraco(c.pageX, c.pageY, c.pressure));
    else adicionarPontoTraco(e.pageX, e.pageY, e.pressure);
    processarDesenhoPendente();
    somMover(e.pageX, e.pageY, e.pressure);
    return true;
  }
  document.addEventListener('pointerrawupdate', (e) => {
    if (e.pointerType !== 'pen') return;
    if (moverCaneta(e)) ultimoRaw = Date.now();
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'pen') return;
    if (Date.now() - ultimoRaw < 80) { ultimoPonteiro.t = Date.now(); return; }
    moverCaneta(e);
  }, true);

  function fimCaneta(e) {
    if (e.pointerType !== 'pen') return;
    ultimoPonteiro.t = Date.now();
    if (penId === null || e.pointerId !== penId) return;
    penId = null;
    gestoDeCaneta = true;
    concluirGesto(e.clientX, e.clientY, penInicio, e.type === 'pointerup');
    gestoDeCaneta = false;
    penInicio = null;
  }
  document.addEventListener('pointerup', fimCaneta, true);
  document.addEventListener('pointercancel', fimCaneta, true);

  document.addEventListener('contextmenu', (e) => {
    if (isEnabled && ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 1500 && !isUIToque(e)) e.preventDefault();
  }, true);

  function toqueEhCaneta(t) {
    if (t.touchType === 'stylus') return true;
    if (t.touchType === 'direct') return false;
    return Date.now() - ultimoPonteiro.t < 500 && ultimoPonteiro.tipo === 'pen';
  }

  function toqueDeveDesenhar(t) {
    if (cfg.dedoDesenha && naZonaRolagem(t.clientX)) return false;
    return toqueEhCaneta(t) || cfg.dedoDesenha;
  }

  function acharToque(lista) {
    for (let i = 0; i < lista.length; i++) {
      if (lista[i].identifier === touchIdDesenho) return lista[i];
    }
    return null;
  }

  document.addEventListener('touchstart', (e) => {
    ultimoToque = Date.now();
    if (!isEnabled || isUIToque(e)) return;
    if (penId !== null) { e.preventDefault(); return; }
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (toqueEhCaneta(t)) {
        if (!(cfg.dedoDesenha && naZonaRolagem(t.clientX))) e.preventDefault();
        return;
      }
    }
    if (isDrawing) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (toqueDeveDesenhar(t)) {
        e.preventDefault();
        touchIdDesenho = t.identifier;
        touchInicio = { t: Date.now(), x: t.clientX, y: t.clientY };
        iniciarTraco(t.pageX, t.pageY);
        return;
      }
    }
  }, { passive: false, capture: true });

  document.addEventListener('touchmove', (e) => {
    if (!isEnabled || !isDrawing || touchIdDesenho === null) return;
    const t = acharToque(e.touches);
    if (!t) return;
    e.preventDefault();
    adicionarPontoTraco(t.pageX, t.pageY);
    processarDesenhoPendente();
  }, { passive: false, capture: true });

  const CLICAVEL_SEL = 'a[href], button, input, select, textarea, label, summary, ' +
    '[role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="radio"], ' +
    '[role="switch"], [role="menuitem"], [role="option"]';

  function elementoClicavel(cx, cy) {
    const el = document.elementFromPoint(cx, cy);
    return el && !el.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup') && el.closest(CLICAVEL_SEL) ? el : null;
  }

  function clicarEm(cx, cy) {
    const el = elementoClicavel(cx, cy);
    if (!el) return;
    ['mousedown', 'mouseup', 'click'].forEach((tipo) => {
      el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy }));
    });
  }

  function extensaoTraco(pts) {
    const p0 = pts[0];
    let m = 0;
    for (const p of pts) m = Math.max(m, Math.hypot(p.x - p0.x, p.y - p0.y));
    return m;
  }

  function concluirGesto(cx, cy, inicio, normal) {
    const toque = normal && inicio && tracoAtual &&
      Date.now() - inicio.t < 450 && extensaoTraco(tracoAtual.points) < 8;
    if (toque && tracoAtual.points.length === 1) {
      const p = tracoAtual.points[0];
      tracoAtual.points.push({ x: p.x + 0.01, y: p.y, p: p.p });
      finalizarTraco();
      redesenharTudo();
    } else {
      finalizarTraco();
    }
  }

  function fimToque(e) {
    ultimoToque = Date.now();
    if (touchIdDesenho === null) return;
    const t = acharToque(e.changedTouches);
    if (!t) return;
    touchIdDesenho = null;
    concluirGesto(t.clientX, t.clientY, touchInicio, e.type === 'touchend');
    touchInicio = null;
  }
  document.addEventListener('touchend', fimToque, true);
  document.addEventListener('touchcancel', fimToque, true);

  let zonaEl = null;
  function criarZona() {
    zonaEl = document.createElement('div');
    zonaEl.id = 'rab-zona-rolagem';
    document.body.appendChild(zonaEl);
  }
  function atualizarZona() {
    if (!zonaEl || !zonaEl.isConnected) criarZona();
    const mostrar = !!document.querySelector('.rab-popup-cfg.rab-open') || (isEnabled && cfg.dedoDesenha);
    zonaEl.style.display = mostrar ? 'block' : 'none';
    if (!mostrar) return;
    zonaEl.style.width = cfg.largura + 'vw';
    zonaEl.style.left  = cfg.lado === 'esquerda' ? '0' : 'auto';
    zonaEl.style.right = cfg.lado === 'direita'  ? '0' : 'auto';
  }

  /* ==========================================
   * 4. INTERFACE GRÁFICA (UI COM ESTILOS INLINE)
   * ========================================== */
  const CORES = [
    { hex: '#e74c3c', nome: 'Vermelho' },
    { hex: '#27ae60', nome: 'Verde'    },
    { hex: '#2980b9', nome: 'Azul'     },
  ];

  const SVG_CACHE = {};
  function getSVGIcon(name, pathData) {
    if (!SVG_CACHE[name]) {
      const str = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${pathData}</svg>`;
      SVG_CACHE[name] = new DOMParser().parseFromString(str, 'image/svg+xml').documentElement;
    }
    return SVG_CACHE[name].cloneNode(true);
  }

  function estilizarBtn(btn) {
    btn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;min-width:36px;min-height:36px;border-radius:8px;background:#fff;border:1px solid #d4d4d8;cursor:pointer;padding:0;margin:0 2px;position:relative;color:#52525b;box-sizing:border-box;flex-shrink:0;';
  }

  function fecharTodosPopups() {
    document.querySelectorAll('.rab-popup').forEach(p => {
      p.classList.remove('rab-open');
      p.style.display = 'none';
    });
  }

  function criarBotoes(tipo) {
    const wrap = document.createElement(tipo === 'float' ? 'div' : 'span');
    if (tipo === 'float') {
      wrap.id = 'rab-wrapper-float';
      wrap.style.cssText = 'display:flex;position:fixed;left:12px;top:50%;transform:translateY(-50%);flex-direction:column;gap:6px;z-index:2147483647;background:rgba(255,255,255,0.95);padding:6px;border-radius:8px;box-shadow:0 4px 15px rgba(0,0,0,0.2);border:1px solid #ccc;';
    } else {
      wrap.className = 'rab-wrapper' + (tipo === 'topo' ? ' rab-wrapper-topo' : '');
      wrap.style.cssText = 'display:inline-flex;align-items:center;gap:0;margin:0 0 0 8px;vertical-align:middle;line-height:0;';
    }

    const BASE = 'rab-btn';

    const btnT = document.createElement('button');
    btnT.className = BASE + ' rab-btn-toggle';
    btnT.title = 'Ativar Rabisco (Alt+R)';
    estilizarBtn(btnT);
    btnT.appendChild(getSVGIcon('caneta', `<path d='M12 20h9'/><path d='M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'/>`));

    const miniDot = document.createElement('span');
    miniDot.className = 'rab-mini-dot';
    miniDot.style.cssText = `width:7px;height:7px;border-radius:50%;position:absolute;bottom:3px;right:3px;border:1px solid rgba(0,0,0,.25);pointer-events:none;background:${color};`;
    btnT.appendChild(miniDot);

    const popup = document.createElement('div');
    popup.className = 'rab-popup';
    popup.style.cssText = tipo === 'float'
      ? 'position:absolute;top:0;left:calc(100% + 8px);background:#fff;border:1px solid #ccc;border-radius:8px;padding:10px;box-shadow:0 4px 18px rgba(0,0,0,.2);display:none;flex-direction:column;gap:8px;z-index:2147483648;min-width:140px;font-family:sans-serif;font-size:12px;color:#333;white-space:nowrap;'
      : tipo === 'topo'
        ? 'position:absolute;top:calc(100% + 6px);right:0;background:#fff;border:1px solid #ccc;border-radius:8px;padding:10px;box-shadow:0 4px 18px rgba(0,0,0,.2);display:none;flex-direction:column;gap:8px;z-index:2147483648;min-width:140px;font-family:sans-serif;font-size:12px;color:#333;white-space:nowrap;'
        : 'position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);background:#fff;border:1px solid #ccc;border-radius:8px;padding:10px;box-shadow:0 4px 18px rgba(0,0,0,.2);display:none;flex-direction:column;gap:8px;z-index:2147483648;min-width:140px;font-family:sans-serif;font-size:12px;color:#333;white-space:nowrap;';

    const rowCores = document.createElement('div');
    rowCores.className = 'rab-pop-row';
    rowCores.style.cssText = 'display:flex;align-items:center;gap:7px;';
    CORES.forEach(({ hex, nome }) => {
      const dot = document.createElement('div');
      dot.className = 'rab-dot' + (hex === color ? ' rab-sel' : '');
      dot.dataset.hex = hex;
      dot.title = nome;
      dot.style.cssText = `width:20px;height:20px;border-radius:50%;cursor:pointer;border:3px solid ${hex === color ? '#222' : 'transparent'};flex-shrink:0;background:${hex};`;
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        color = hex;
        setAtivo(true); setBorracha(false);
        fecharTodosPopups();
      });
      rowCores.appendChild(dot);
    });
    popup.appendChild(rowCores);

    const rowEsp = document.createElement('div');
    rowEsp.className = 'rab-pop-row';
    rowEsp.style.cssText = 'display:flex;align-items:center;gap:7px;';
    const spanEsp = document.createElement('span');
    spanEsp.textContent = 'Esp:';
    rowEsp.appendChild(spanEsp);

    const slider = document.createElement('input');
    slider.type = 'range'; slider.className = 'rab-slider';
    slider.min = 1; slider.max = 26; slider.value = lineWidth;
    slider.style.width = '90px';
    slider.addEventListener('click', e => e.stopPropagation());
    slider.addEventListener('input', () => {
      lineWidth = parseInt(slider.value);
      document.querySelectorAll('.rab-slider').forEach(sl => sl.value = lineWidth);
    });
    rowEsp.appendChild(slider);
    popup.appendChild(rowEsp);
    btnT.appendChild(popup);

    btnT.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() - lpTime < 800) return;
      if (popup.classList.contains('rab-open')) {
        popup.classList.remove('rab-open');
        popup.style.display = 'none';
        return;
      }
      setAtivo(!isEnabled);
    });
    let lpTimer = null, lpTime = 0;
    const abrirPopup = () => {
      lpTime = Date.now();
      const vaiAbrir = !popup.classList.contains('rab-open');
      fecharTodosPopups();
      if (vaiAbrir) {
        popup.classList.add('rab-open');
        popup.style.display = 'flex';
      }
    };
    btnT.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (Date.now() - lpTime < 800) return;
      abrirPopup();
    });
    btnT.addEventListener('touchstart', () => {
      clearTimeout(lpTimer);
      lpTimer = setTimeout(abrirPopup, 450);
    }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach(ev =>
      btnT.addEventListener(ev, () => clearTimeout(lpTimer), { passive: true }));

    const btnB = document.createElement('button');
    btnB.className = BASE + ' rab-btn-borracha';
    btnB.title = 'Borracha';
    estilizarBtn(btnB);
    btnB.appendChild(getSVGIcon('borracha', `<path d='m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21'/><path d='M22 21H7'/><path d='m5 11 9 9'/>`));
    btnB.addEventListener('click', (e) => {
      e.stopPropagation();
      const novo = !isBorracha;
      setBorracha(novo);
      if (novo && !isEnabled) setAtivo(true);
    });

    const btnS = document.createElement('button');
    btnS.className = BASE + ' rab-btn-som';
    estilizarBtn(btnS);
    btnS.addEventListener('click', (e) => {
      e.stopPropagation();
      somLigado = !somLigado;
      try { localStorage.setItem('rabisco_som_v1', somLigado ? '1' : '0'); } catch (err) {}
      if (somLigado) {
        const c = somInit();
        if (c && c.state !== 'running') { try { c.resume(); } catch (err) {} }
      } else somParar();
      aplicarEstado(document);
    });

    const btnD = document.createElement('button');
    btnD.className = BASE + ' rab-btn-desfazer';
    btnD.title = 'Desfazer (Alt+Z)';
    estilizarBtn(btnD);
    btnD.appendChild(getSVGIcon('desfazer', `<path d='M3 7v6h6'/><path d='M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'/>`));
    btnD.addEventListener('click', (e) => { e.stopPropagation(); desfazer(); });

    const btnL = document.createElement('button');
    btnL.className = BASE + ' rab-btn-limpar';
    btnL.title = 'Apagar tudo';
    estilizarBtn(btnL);
    btnL.appendChild(getSVGIcon('lixeira', `<polyline points='3 6 5 6 21 6'/><path d='M19 6l-1 14H6L5 6'/><path d='M10 11v6'/><path d='M14 11v6'/><path d='M9 6V4h6v2'/>`));
    btnL.addEventListener('click', (e) => {
      e.stopPropagation();
      salvarSnapshot();
      tracos = [];
      if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
      agendarSalvamento();
    });

    const btnC = document.createElement('button');
    btnC.className = BASE + ' rab-btn-conf';
    btnC.title = 'Configurações';
    estilizarBtn(btnC);
    btnC.appendChild(getSVGIcon('engrenagem', `<circle cx='12' cy='12' r='3'/><path d='M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'/>`));

    const popupC = document.createElement('div');
    popupC.className = 'rab-popup rab-popup-conf';
    popupC.style.cssText = popup.style.cssText + 'min-width:240px;';
    const ITENS_CONF = [
      ['barraLateral', 'Barra lateral'],
      ['circulo', 'Responder circulando a letra'],
      ['avisosCirculo', 'Avisos do círculo (teste)']
    ];
    ITENS_CONF.forEach(([k, rotulo]) => {
      const lab = document.createElement('label');
      lab.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;';
      const chk = document.createElement('input');
      chk.type = 'checkbox'; chk.className = 'rab-chk'; chk.dataset.k = k; chk.checked = !!conf[k];
      chk.style.cssText = 'width:18px;height:18px;margin:0;';
      chk.addEventListener('change', () => { conf[k] = chk.checked; salvarConf(); aplicarConf(); });
      lab.appendChild(chk);
      lab.appendChild(document.createTextNode(rotulo));
      popupC.appendChild(lab);
    });
    const btnEstrutura = document.createElement('div');
    btnEstrutura.setAttribute('role', 'button');
    btnEstrutura.textContent = 'Copiar estrutura da questão…';
    btnEstrutura.style.cssText = 'padding:9px 10px;border:1px solid #d4d4d8;border-radius:8px;background:#f4f4f5;cursor:pointer;font-size:13px;margin-top:4px;';
    btnEstrutura.addEventListener('click', (e) => {
      e.stopPropagation();
      fecharTodosPopups();
      abrirModalTexto('Estrutura da questão (copie e cole no chat)', estruturaDaQuestao());
    });
    popupC.appendChild(btnEstrutura);
    popupC.addEventListener('click', (e) => e.stopPropagation());
    btnC.appendChild(popupC);
    btnC.addEventListener('click', (e) => {
      e.stopPropagation();
      const vaiAbrir = !popupC.classList.contains('rab-open');
      fecharTodosPopups();
      if (vaiAbrir) { popupC.classList.add('rab-open'); popupC.style.display = 'flex'; }
    });

    wrap.appendChild(btnT);
    wrap.appendChild(btnB);
    wrap.appendChild(btnS);
    wrap.appendChild(btnD);
    wrap.appendChild(btnL);
    wrap.appendChild(btnC);

    aplicarEstado(wrap);
    return wrap;
  }

  function aplicarConf() {
    document.querySelectorAll('.rab-chk').forEach((c) => { c.checked = !!conf[c.dataset.k]; });
    injetar();
  }

  function aplicarEstado(raiz) {
    raiz.querySelectorAll('.rab-btn-toggle').forEach(btn => {
      btn.classList.toggle('rab-on', isEnabled);
      if (isEnabled) {
        btn.style.setProperty('background-color', color, 'important');
        btn.style.setProperty('border-color', color, 'important');
        btn.style.setProperty('color', '#fff', 'important');
      } else {
        btn.style.setProperty('background-color', '#fff', 'important');
        btn.style.setProperty('border-color', '#d4d4d8', 'important');
        btn.style.setProperty('color', '#52525b', 'important');
      }
      const svg = btn.querySelector(':scope > svg');
      if (svg) svg.style.stroke = isEnabled ? '#fff' : '#52525b';
    });
    raiz.querySelectorAll('.rab-btn-borracha').forEach(btn => {
      btn.classList.toggle('rab-on', isBorracha);
      btn.style.setProperty('background-color', isBorracha ? '#d68910' : '#fff', 'important');
      btn.style.setProperty('border-color', isBorracha ? '#b7770d' : '#d4d4d8', 'important');
      btn.style.setProperty('color', isBorracha ? '#fff' : '#52525b', 'important');
      const svg = btn.querySelector(':scope > svg');
      if (svg) svg.style.stroke = isBorracha ? '#fff' : '#52525b';
    });
    raiz.querySelectorAll('.rab-btn-som').forEach(btn => {
      btn.classList.toggle('rab-mudo', !somLigado);
      btn.style.setProperty('color', somLigado ? '#52525b' : '#c0392b', 'important');
      btn.title = somLigado ? 'Som do risco: ligado (toque para silenciar)' : 'Som do risco: mudo (toque para ligar)';
      const icone = somLigado
        ? getSVGIcon('som-on', `<path d='M11 5L6 9H2v6h4l5 4z'/><path d='M15.5 8.5a5 5 0 0 1 0 7'/><path d='M19 5a9 9 0 0 1 0 14'/>`)
        : getSVGIcon('som-off', `<path d='M11 5L6 9H2v6h4l5 4z'/><line x1='22' y1='9' x2='16' y2='15'/><line x1='16' y1='9' x2='22' y2='15'/>`);
      const antigo = btn.querySelector(':scope > svg');
      if (antigo) antigo.replaceWith(icone); else btn.prepend(icone);
    });
    raiz.querySelectorAll('.rab-mini-dot').forEach(md => { md.style.background = color; });
    raiz.querySelectorAll('.rab-dot').forEach(d => {
      d.classList.toggle('rab-sel', d.dataset.hex === color);
      d.style.borderColor = d.dataset.hex === color ? '#222' : 'transparent';
    });
    raiz.querySelectorAll('.rab-slider').forEach(sl => { sl.value = lineWidth; });
  }

  function setAtivo(on) {
    isEnabled = on;
    if (!on) {
      isBorracha = false;
      document.body.classList.remove('rab-modo-desenho', 'rab-modo-borracha');
    } else if (!isBorracha) {
      document.body.classList.add('rab-modo-desenho');
      document.body.classList.remove('rab-modo-borracha');
    }
    aplicarEstado(document);
    atualizarZona();
    if (on) ajustarERedesenhar();
  }

  function setBorracha(on) {
    isBorracha = on;
    if (on) {
      document.body.classList.add('rab-modo-borracha');
      document.body.classList.remove('rab-modo-desenho');
    } else {
      document.body.classList.remove('rab-modo-borracha');
      if (isEnabled) document.body.classList.add('rab-modo-desenho');
    }
    aplicarEstado(document);
  }

  /* ==========================================
   * 5. PERSISTÊNCIA LOCAL
   * ========================================== */
  function salvarSnapshot() {
    if (historico.length >= MAX_HIST) historico.shift();
    historico.push(JSON.stringify(tracos));
  }
  function desfazer() {
    if (!historico.length) return;
    tracos = JSON.parse(historico.pop());
    redesenharTudo();
    agendarSalvamento();
  }
  function agendarSalvamento() {
    if (!PERSISTIR_RISCOS) return;
    clearTimeout(saveTimer);
    const gen = geracaoSalvamento;
    const key = storageKey();
    saveTimer = setTimeout(() => {
      // descarta salvamento "velho" se a questão mudou no meio do caminho
      if (gen !== geracaoSalvamento || key !== storageKey()) return;
      try { localStorage.setItem(key, JSON.stringify(tracos)); } catch (e) {}
    }, SAVE_DELAY);
  }
  function purgarRiscosSalvos() {
    try {
      const apagar = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf('rabisco_vq_v1_') === 0) apagar.push(k);
      }
      apagar.forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
  }
  function carregarTracos() {
    if (!PERSISTIR_RISCOS) return;
    try {
      let d = localStorage.getItem(storageKey());
      if (!d) return;
      tracos = JSON.parse(d);
      ancoraTopo = getAncoraTop();
      if (alinharTracos()) agendarSalvamento();
      paginaH = medirPaginaH();
      posicionarJanela(true);
      redesenharTudo();
    } catch (e) { tracos = []; }
  }

  /* ==========================================
   * 6. CICLO DE POSICIONAMENTO E INJEÇÃO (VerdeQ)
   * ========================================== */
  let ajusteTimer;
  function verificarDeslocamento() { ajustarERedesenhar(); }

  document.addEventListener('click', (e) => {
    fecharTodosPopups();
    atualizarZona();
    if (e.target.closest('button, a, [role="button"], [role="tab"]')) {
      clearTimeout(ajusteTimer);
      ajusteTimer = setTimeout(verificarDeslocamento, 300);
      setTimeout(verificarTroca, 300);
      setTimeout(verificarTroca, 1200);
      setTimeout(verificarDeslocamento, 1500);
      setTimeout(verificarDeslocamento, 4000);
    }
  });

  window.addEventListener('resize', () => {
    clearTimeout(ajusteTimer);
    ajusteTimer = setTimeout(() => { if (!isDrawing) ajustarERedesenhar(); }, 300);
  });

  function getQuestaoId() {
    const comp = document.getElementById('compartilhar');
    if (comp && comp.dataset && comp.dataset.url) {
      const m = comp.dataset.url.match(/\/questao\/(\d+)/);
      if (m) return `vq_q_${m[1]}`;
    }
    const rev = document.querySelector('[data-revisar^="questao:"]');
    if (rev) {
      const m = rev.getAttribute('data-revisar').match(/questao:(\d+)/);
      if (m) return `vq_q_${m[1]}`;
    }
    const mUrl = location.pathname.match(/\/cadernos\/(\d+)\/q\/(\d+)/);
    if (mUrl) return `vq_${mUrl[1]}_${mUrl[2]}`;
    return `vq_${location.href}`;
  }

  let questaoIdAtual = null;

  function verificarTroca() {
    const novoId = getQuestaoId();
    if (!novoId || novoId === questaoIdAtual) return;
    const antigo = questaoIdAtual;
    clearTimeout(saveTimer);
    geracaoSalvamento++;
    clearTimeout(respTimer); esconderAviso();
    isDrawing = false; tracoAtual = null;
    if (antigo !== null) {
      if (APAGAR_SALVO_AO_TROCAR) purgarRiscosSalvos();
      tracos = []; historico = [];
      limparCanvas();
    }
    questaoIdAtual = novoId;
    ancora = encontrarAncora();
    ancoraTopo = getAncoraTop();
    carregarTracos();
  }

  setTimeout(() => { if (somLigado) somInit(); }, 1500);

  function iniciarCicloSeguro() {
    setInterval(() => {
      garantirCss();
      verificarTroca();
      garantirCanvas();
      injetar();
      atualizarZona();
      if ((tracos.length || isEnabled) && !isDrawing) ajustarERedesenhar();

      const floatMenu = document.getElementById('rab-wrapper-float');
      if (floatMenu) {
        const calcLeft = FLOAT_FOLGA + 'px';
        if (calcLeft !== lastFloatLeft) {
          floatMenu.style.left = calcLeft;
          lastFloatLeft = calcLeft;
        }
      }
    }, 300);
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'r') setAtivo(!isEnabled);
    if (e.altKey && e.key.toLowerCase() === 'z') desfazer();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { setTimeout(verificarTroca, 300); setTimeout(verificarTroca, 1200); }
  });

  function questaoEhMuitoGrande(barraTopo, btnResponder) {
    if (!btnResponder) return false;
    const vh = Math.max(window.innerHeight || 0, document.documentElement.clientHeight || 0) || 800;
    const rResp = btnResponder.getBoundingClientRect();
    const respAbsY = rResp.top + window.scrollY;
    const topoAbsY = barraTopo ? (barraTopo.getBoundingClientRect().top + window.scrollY) : 0;
    // Aparece quando a distância entre a barra do topo e o botão "Responder" ultrapassa 1 tela inteira
    return (respAbsY - topoAbsY) > vh * 1.05;
  }

  function injetar() {
    // 1. Barra superior da questão — exatamente antes do divisor "|" (.q-ferr-div)
    const barraTopo = document.querySelector('.q-ferr.icones-questao');
    const divisor = barraTopo && barraTopo.querySelector(':scope > .q-ferr-div');
    if (barraTopo && divisor && !barraTopo.querySelector(':scope > .rab-wrapper-topo')) {
      const wTopo = criarBotoes('topo');
      wTopo.style.margin = '0 6px 0 6px';
      barraTopo.insertBefore(wTopo, divisor);
    }

    // 2. Barra de baixo (ao lado do botão "Responder") — só aparece se a questão for muito grande
    const botoes = Array.from(document.querySelectorAll('button'));
    const btnResponder = botoes.find(b => b.textContent.trim() === 'Responder');
    const containerResp = btnResponder && btnResponder.parentElement;
    const barraBaixoExistente = containerResp && containerResp.querySelector(':scope > .rab-wrapper:not(.rab-wrapper-topo)');
    if (containerResp && questaoEhMuitoGrande(barraTopo, btnResponder)) {
      if (!barraBaixoExistente) {
        const w = criarBotoes('inline');
        containerResp.appendChild(w);
      } else {
        barraBaixoExistente.style.display = 'inline-flex';
      }
    } else if (barraBaixoExistente) {
      barraBaixoExistente.remove();
    }

    // 3. Barra lateral flutuante (opcional: ligue no menu de configurações)
    const floatMenu = document.getElementById('rab-wrapper-float');
    if (conf.barraLateral) {
      if (!floatMenu && document.body) document.body.appendChild(criarBotoes('float'));
    } else if (floatMenu) {
      floatMenu.remove();
    }

    const nova = encontrarAncora();
    if (nova !== ancora) { ancora = nova; ancoraTopo = getAncoraTop(); }
  }

  const origPush = history.pushState.bind(history);
  const origReplace = history.replaceState.bind(history);
  history.pushState = function (...a) { origPush(...a); setTimeout(verificarTroca, 300); setTimeout(verificarTroca, 1200); };
  history.replaceState = function (...a) { origReplace(...a); setTimeout(verificarTroca, 300); };
  window.addEventListener('popstate', () => { setTimeout(verificarTroca, 300); setTimeout(verificarTroca, 1200); });

  /* Iniciar Aplicação */
  criarCanvas();
  criarZona();
  injetar();
  if (!PERSISTIR_RISCOS) purgarRiscosSalvos(); // limpa o que versões anteriores deixaram salvo
  verificarTroca();
  setAtivo(true);
  // voltar pelo histórico pode restaurar a página inteira (bfcache) com os riscos em memória
  window.addEventListener('pageshow', (e) => {
    if (!PERSISTIR_RISCOS && e.persisted) {
      clearTimeout(saveTimer);
      tracos = []; historico = []; tracoAtual = null; isDrawing = false;
      limparCanvas();
      purgarRiscosSalvos();
    }
  });
  iniciarCicloSeguro();

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { if (tracos.length || isEnabled) agendarVerificacao(100); });
    ro.observe(document.body);
    ro.observe(document.documentElement);
  }
  document.addEventListener('load', (e) => {
    if ((tracos.length || isEnabled) && e.target && e.target.tagName === 'IMG') agendarVerificacao(100);
  }, true);

  let scrollPendente = false;
  window.addEventListener('scroll', () => {
    if (scrollPendente || isDrawing) return;
    scrollPendente = true;
    requestAnimationFrame(() => {
      scrollPendente = false;
      if (posicionarJanela(false)) redesenharTudo();
    });
  }, { passive: true });

  console.log('⚡ Rabiscador VerdeQ 9.8.2 (menu de configurações + barra lateral opcional + círculo tolerante + círculo responde + apagar ao trocar + barra inferior sob demanda + borracha por stroke S Pen + sem clique caneta + âncora margem)');
})();
