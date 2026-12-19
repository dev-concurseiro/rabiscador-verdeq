(function () {
  'use strict';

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
  // Pressão da caneta: traço mais fino/grosso conforme o aperto (padrão: ligada)
  const usarPressao = true;

/* ==========================================
   * SOM DO RISCO (gravações reais da S Pen via Web Audio, com fallback sintético)
   * O volume, brilho e pitch acompanham a velocidade e a pressão da caneta.
   * Parado = silêncio. A borracha usa a gravação real borracha.mp3.
   * ========================================== */
  let somLigado = true;
  try { somLigado = localStorage.getItem('rabisco_som_v1') !== '0'; } catch (e) {}

  const SOM_VEL_REF = 480;    // velocidade (px/s) em que o som chega ao volume máximo
  const SOM_VEL_MIN = 14;     // abaixo desta velocidade (caneta parada na tela), o som zera (permite desacelerar no topo das curvas)
  const SOM_VOLUME = 1.35;    // volume máximo (o volume de mídia do tablet também vale)

  // Nomes exatos dos arquivos dentro de app/src/main/assets/som/
  const SOM_ARQUIVOS = {
    stylus:   ['caneta.mp3'],
    borracha: []
  };

  // Timbre do som sintético (usado apenas como reserva se algum .mp3 falhar).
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
  const SOM_VOL_GRAVACAO = 1.75;  // ganho suave para os áudios da S Pen
  let somPerfil = 'stylus';
  try { const sp = localStorage.getItem('rabisco_som_perfil_v1'); if (sp && SOM_ESTILOS.includes(sp)) somPerfil = sp; } catch (e) {}

  const som = { ctx: null, ganho: null, gPen: null, gBor: null, fontePen: null, fonteBor: null,
                hpPen: null, lpPen: null, hpBor: null, lpBor: null, tex: {}, banco: {}, carregando: {}, sintetico: true,
                ativo: false, apagar: false, vel: 0, dist: 0, t: 0, tEvt: 0, x: 0, y: 0, dxAnt: 0, dyAnt: 0,
                hist: [], ax: 0, ay: 0, sx: 0, sy: 0, sLen: 0, dipT: 0, dipMin: 1, dipAg: 0, fase: 0, m: 0, tM: 0, vAnt: 0, tAnt: 0, boost: 0, alvoAnt: 0, tAtualiza: 0 };

  // ----- som sintético (reserva) -----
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

  // ----- gravações reais -----
  // Deixa a gravação "em loop": corta as pontas do codec e mistura o fim com o começo (sem estalo)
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

  // Nível alvo (RMS) das gravações. A gravação original da caneta é MUITO baixa (~ -48 dBFS), então ela é
  // normalizada ao carregar; os picos raros são arredondados (tanh) para não estourar.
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
          if (som.ativo && som.apagar) {
            somIniciarFonteBor();
          }
        }
      }
    });
    return som.carregando[id];
  }

  // ----- reprodução -----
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
      const camada = () => {                              // volume da camada -> filtros -> mix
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

  // Um traço novo = uma gravação sorteada, começando num ponto aleatório
  function somIniciarFontePen() {
    const ctx = som.ctx;
    somPararFontePen();
    const banco = som.banco[somPerfil];
    let buf;
    if (banco && banco.length) {
      buf = banco[Math.floor(Math.random() * banco.length)];
      som.sintetico = false;
      som.hpPen.frequency.value = 320;                     // mantém o corpo suave do papel sem embolar
      som.lpPen.frequency.value = 3000;                    // timbre macio e aveludado estilo Samsung Notes
    } else {
      buf = somTextura(ctx, somPerfil);                    // reserva enquanto as gravações não carregam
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

  function somTrocarPerfil(id) {
    if (!SOM_ESTILOS.includes(id)) return Promise.resolve();
    somPerfil = id;
    try { localStorage.setItem('rabisco_som_perfil_v1', id); } catch (e) {}
    if (!som.ctx) return Promise.resolve();
    return somCarregarBanco(id);
  }

  // Toca um pedacinho do som escolhido (ao trocar de estilo)
  function somPrever() {
    if (!somLigado) return;
    const ctx = somInit();
    if (!ctx) return;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
    const t = ctx.currentTime;
    somIniciarFontePen();
    som.gPen.gain.setTargetAtTime(1, t, 0.01);
    som.gBor.gain.setTargetAtTime(0, t, 0.01);
    const vol = som.sintetico ? SOM_PERFIS[somPerfil].vol : SOM_VOL_GRAVACAO;
    som.ganho.gain.setTargetAtTime(SOM_VOLUME * 0.45 * vol, t, 0.02);
    som.ganho.gain.setTargetAtTime(0, t + 1.0, 0.05);
    som.fontePen && som.fontePen.f.stop(t + 1.25);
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
    somSilenciarAgora(0.005);                              // começa em silêncio até haver movimento real
    if (!apagar) {
      somIniciarFontePen();
    }
    som.gPen.gain.setTargetAtTime(apagar ? 0 : 1, t, 0.01);
    som.gBor.gain.setTargetAtTime(0, t, 0.01);
  }

  // ----- Resposta do som ao movimento -----
  const SOM_TETO = 0.58;          // volume máximo suave, sem estourar
  const SOM_JANELA_MS = 28;       // janela curta para acompanhar curvas fechadas (como no "m") sem atraso
  const SOM_ESQUINA_COS = 0.15;   // só considera esquina acima de ~81° (curvas redondas fluem sem corte)
  const SOM_ESQUINA_MIN = 4;      // px mínimos de cada trecho para medir a direção
  const SOM_QUEDA = 0.28;         // respiração suave nas curvas, sem apagar o traço contínuo
  const SOM_SURTO = 0.14;         // leve abertura logo após a curva
  // Tom e brilho naturais e suaves (ponta de feltro/papel do Samsung Notes)
  const SOM_TOM = 1.03;
  const SOM_BRILHO_DB = -1.5;
  // Direção contínua (arcos do "m", "n", "u", "o"): modulação contínua conforme o ângulo do traço
  const SOM_DIRECAO_TOM = 0.065;      // +-6.5% no tom entre subida e descida do arco
  const SOM_DIRECAO_BRILHO = 0.26;    // +-26% na abertura do filtro passa-baixa
  const SOM_DIRECAO_VOL = 0.11;       // +-11% no volume entre subida e descida
  const SOM_DIRECAO_GRAUS = -45;      // direção "aberta": -45° = para cima e à direita
  const SOM_DIRECAO_SUAVE_MS = 26;    // acompanha a mudança de direção nos arcos curtos sem engasgar
  const SOM_ALTERNA = 0.025;          // diferença sutil entre arcos

  // Troca, sem estalo, para outro ponto da gravação (apenas em vértices muito fechados)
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
    // Em curvas contínuas (como os arcos do "m"), mantém pelo menos 35% do som para não engasgar
    som.dipMin = Math.max(0.35, 1 - SOM_QUEDA * 1.15 * agudez);
    som.fase ^= 1;
    // Só troca o trecho da gravação em bicos muito agudos (> ~105°), preservando a continuidade das curvas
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

    // Ignora micro-tremores do digitalizador quando a caneta está parada encostada na tela
    const movPx = Math.hypot(x - som.x, y - som.y);
    if (movPx < 0.75) {
      if (agora - som.tEvt > 35 && som.alvoAnt > 0) {
        som.vel = 0;
        som.boost = 0;
        somSilenciarAgora(0.012);
      }
      return;
    }

    som.x = x; som.y = y; som.tEvt = agora;

    const h = som.hist;
    h.push({ t: agora, x, y });
    while (h.length > 2 && agora - h[0].t > SOM_JANELA_MS) h.shift();

    // Direção: compara o trecho atual com o anterior (só depois de andar o mínimo, para ignorar tremida)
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
    const v = len / span * 1000 / Math.sqrt(k);   // px/s (corrigido pelo zoom do modo desktop)
    som.vel = v;

    // Se a caneta estiver parada na tela, corta o som
    if (v < SOM_VEL_MIN || len < 0.9) {
      som.boost = 0;
      som.vAnt = v;
      som.tAnt = agora;
      if (som.alvoAnt > 0) somSilenciarAgora(0.012);
      return;
    }

    // Aceleração: arrancada dá um reforço suave que decai rápido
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
      som.fonteBor.playbackRate.setTargetAtTime(temGravacaoBor ? (SOM_TOM - 0.02 + nv * 0.10) : (0.85 + nv * 0.30), t, 0.12);
      return;
    }

    // Direção contínua: usa os últimos pontos da curva para resposta imediata na subida e descida dos arcos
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

    // Forma da curva e tom alternado entre subida e descida
    const f = somFatorEsquina(agora);
    const sinal = som.fase ? 1 : -1;
    const tom = (1 + sinal * SOM_ALTERNA) * (1 + SOM_DIRECAO_TOM * mDir);

    // Curva suave (nv^0.75): mantém presença nas curvas arredondadas sem estridência
    const alvo = Math.min(SOM_TETO * Math.pow(nv, 0.75) * (0.75 + 0.5 * p) * f * (1 + SOM_DIRECAO_VOL * mDir), 0.85);
    som.ganho.gain.cancelScheduledValues(t);
    som.ganho.gain.setTargetAtTime(alvo, t, alvo > som.alvoAnt ? 0.012 : 0.022);
    som.alvoAnt = alvo;

    // Filtro passa-baixa controlado para manter o timbre aveludado e sem estridência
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

  // Caneta parada (ainda encostada) = silêncio imediato; sem uso por alguns segundos = suspende o áudio
  let somOcioso = 0;
  setInterval(() => {
    if (!som.ctx) return;
    if (som.ativo && performance.now() - som.tEvt > 35) {
      if (som.alvoAnt > 0 || som.vel > 0) {
        som.vel = 0;
        som.boost = 0;
        somSilenciarAgora(0.010);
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

  // Elementos do Canvas
  let ctx        = null;
  let canvas     = null;

  // Variáveis de Performance
  let ancora     = null;
  let ancoraTopo = 0;
  let hasPendingDraw = false;
  let ultimoPontoDesenhado = 0;
  let lastFloatLeft = '';

  // Âncoras por traço: cada traço acompanha o elemento da página onde ele começou
  const elTraco = new WeakMap();   // traço -> elemento âncora (fora do localStorage)
  const ocultos = new WeakSet();   // traços cuja âncora não está visível agora (ex.: comentários fechados)
  let ancoraElTraco = null;
  let verifTimer = null;

  // Canvas "em janela": só cobre a área visível (+ margem), em alta resolução, em vez da página inteira
  let escala   = 1;   // pixels do canvas por pixel CSS (nitidez)
  let janelaY  = 0;   // topo da janela, em coordenadas da página
  let janelaH  = 0;
  let janelaW  = 0;
  let paginaH  = 0;

  // Entrada por toque: S-Pen risca, dedo rola (a menos que "dedo desenha" esteja ativo)
  let ultimoToque = 0;
  let touchIdDesenho = null;
  let touchInicio = null;   // { t, x, y } do toque que está riscando (para reconhecer um "toque simples")
  let penId = null;         // pointerId da caneta que está riscando/apagando agora
  let penInicio = null;     // { t, x, y, apagar } do gesto da caneta

  // Configuração da área de rolagem (vale para todas as páginas)
  const CFG_KEY = 'rabisco_cfg_v1';
  // Dedo só rola a página; só a S-Pen risca (a antiga área de rolagem do dedo foi removida)
  const cfg = { dedoDesenha: false, lado: 'direita', largura: 20 };
  function salvarCfg() {}

  const SAVE_DELAY = 900;
  // --- Específico do QConcursos ---
  const CARD_SEL = '[data-e2e="question-item"]';

  const diag = { down: 0, move: 0, raw: 0, up: 0, cancel: 0, sel: 0, ctx: 0, touch: '-', ult: '-' };
  let diagTimer = null;
  function atualizarDiag() {
    if (!DIAGNOSTICO || diagTimer) return;
    diagTimer = setTimeout(() => {
      diagTimer = null;
      try {
        let box = document.getElementById('rab-diag');
        if (!box) {
          box = document.createElement('div');
          box.id = 'rab-diag';
          box.style.cssText = 'position:fixed;left:8px;bottom:60px;z-index:2147483647;pointer-events:none;background:rgba(255,255,255,.92);' +
            'border:1px solid #888;border-radius:6px;padding:4px 6px;font:11px/1.35 monospace;color:#111;white-space:pre';
          (document.body || document.documentElement).appendChild(box);
        }
        box.textContent = 'ULT: ' + diag.ult + '\ntouch: ' + diag.touch +
          '\ndown=' + diag.down + ' move=' + diag.move + ' raw=' + diag.raw + ' up=' + diag.up + ' CANCEL=' + diag.cancel +
          '\nselecao=' + diag.sel + ' menu=' + diag.ctx + ' ligado=' + isEnabled;
      } catch (e) {}
    }, 120);
  }

  // Se algo do rabiscador falhar, mostra o erro numa caixinha (toque nela para fechar)
  function mostrarErro(msg) {
    try {
      let box = document.getElementById('rab-erro');
      if (!box) {
        box = document.createElement('div');
        box.id = 'rab-erro';
        box.style.cssText = 'position:fixed;left:8px;bottom:8px;max-width:70vw;z-index:2147483647;background:#fff;' +
          'border:2px solid #c0392b;border-radius:6px;padding:6px 8px;font:12px/1.4 monospace;color:#222;white-space:pre-wrap';
        box.addEventListener('click', () => box.remove());
        (document.body || document.documentElement).appendChild(box);
      }
      box.textContent = ('Rabiscador: ' + msg + '\n' + (box.textContent.replace(/^Rabiscador: /, '') || '')).slice(0, 400);
    } catch (e) {}
  }
  window.addEventListener('error', (ev) => {
    if (ev && ev.message && /rab|tra[cç]o|canvas|ctx/i.test(ev.message + (ev.filename || ''))) mostrarErro(ev.message + ' (linha ' + ev.lineno + ')');
  });
  const ANCORA_SELECTORS = [CARD_SEL, '.question-list-item', 'main', 'body'];
  // true = ao sair de uma questão, o rabisco salvo dela também é apagado (comportamento "apagar ao mudar")
  const APAGAR_SALVO_AO_TROCAR = true;
  // Distância (px) entre a barra lateral e o card, para não cobrir a tesoura das alternativas
  const FLOAT_FOLGA = 50;
  // Painel de diagnóstico da caneta (canto inferior esquerdo). Ponha false quando tudo estiver funcionando.
  const DIAGNOSTICO = false;
  // Canvas "desincronizado": o traço vai à tela sem esperar o próximo quadro da página (menos atraso).
  // Se o traço parecer se mover em relação ao texto ao rolar a página, troque para false.
  const BAIXA_LATENCIA = false;

  function chave(id) { return 'rabisco_qc_v1_' + id; }
  function storageKey() {
    return chave(questaoIdAtual || getQuestaoId() || 'sem-id');
  }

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

  // Altura real da página, sem contar o próprio canvas (que ficaria só crescendo)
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

  // Posiciona a janela do canvas ao redor da tela atual. Retorna true se mudou (precisa redesenhar).
  function posicionarJanela(forcar) {
    if (!canvas || !ctx) return false;
    const vh = Math.max(window.innerHeight || 0, document.documentElement.clientHeight || 0) || 800;
    const novaEscala = Math.min(window.devicePixelRatio || 1, 2);
    const w  = document.documentElement.clientWidth || window.innerWidth;
    // Janela do canvas: ~1,5 a 2,4 telas de altura e no máximo 4096 px reais (acima disso fica lento)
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
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d', BAIXA_LATENCIA ? { alpha: true, desynchronized: true } : { alpha: true });
    paginaH = medirPaginaH();
    posicionarJanela(true);
  }

  // O site é React: se ele recriar o <body>, o canvas sai do DOM e o traço "desaparece".
  // Aqui o canvas é recolocado (o mesmo elemento, com o mesmo contexto) sempre que sumir.
  function garantirCanvas() {
    if (!canvas || !ctx) { criarCanvas(); return; }
    if (!canvas.isConnected && document.body) {
      document.body.appendChild(canvas);
      paginaH = medirPaginaH();
      posicionarJanela(true);
      redesenharTudo();
    }
  }

  /* ==========================================
   * 2b. ÂNCORAS: o traço segue o elemento onde começou
   * ========================================== */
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

  // Menor elemento "de bloco" sob o ponto: parágrafo, item de lista, etc.
  function escolherAncora(x, y) {
    let el = null;
    try { el = document.elementFromPoint(x - window.scrollX, y - window.scrollY); } catch (e) {}
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup')) return null;
      const d = getComputedStyle(el).display;
      if (d !== 'none' && d !== 'contents' && d.indexOf('inline') !== 0) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return el;
      }
      el = el.parentElement;
    }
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

  // Reposiciona cada traço conforme a posição ATUAL do seu elemento. Retorna true se algo mudou.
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

    // Traços antigos (sem âncora própria): comportamento antigo, seguindo a âncora global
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

  // Espessura do segmento a→b conforme a pressão média (0 a 1); sem pressão = espessura normal
  function larguraSegmento(t, a, b) {
    if (!t.pr || t.eraser || a.p === undefined || b.p === undefined) return t.width;
    const f = 0.35 + 1.25 * ((a.p + b.p) / 2);
    return t.width * Math.max(0.3, Math.min(1.8, f));
  }

  // Desenha o traço a partir do ponto i0 (usa o estilo já configurado no ctx)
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

  // ----- BORRACHA DE TRAÇO (STROKE ERASER) -----
  let snapshotSalvoBorrachaGesto = false;
  let posicaoBorrachaAtual = null;

  function distanciaPontoSegmento(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return Math.hypot(px - projX, py - projY);
  }

  function somPulsoBorracha() {}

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
        const d = distanciaPontoSegmento(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y);
        if (d <= tol) {
          colidiu = true;
          break;
        }
      }

      if (colidiu) {
        removidos.push(i);
      }
    }

    if (removidos.length > 0) {
      if (!snapshotSalvoBorrachaGesto) {
        salvarSnapshot();
        snapshotSalvoBorrachaGesto = true;
      }
      for (const idx of removidos) {
        tracos.splice(idx, 1);
      }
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
      // não desenha traços que estão fora da janela do canvas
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
   * 3. LISTENERS DE EVENTOS (Mouses e Touch)
   * ========================================== */
  function isUIElement(e) {
    return e.target.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup, button, a, input, select, textarea, [role="button"]') !== null;
  }

  // Toque: ignora só a interface da extensão e campos de formulário. Botões/links/alternativas
  // da questão podem ser riscados; um toque simples nelas continua sendo um clique normal.
  function isUIToque(e) {
    return e.target.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup, input, select, textarea') !== null;
  }

  let ancoraPend = null;   // escolha da âncora adiada (o traço aparece antes)

  function resolverAncoraPendente() {
    const p = ancoraPend;
    if (!p) return;
    ancoraPend = null;
    const el = escolherAncora(p.x, p.y);
    const caminho = el ? caminhoDe(el) : null;
    if (!caminho) return;
    const pos = posEl(el);
    p.t.a = { p: caminho, t: pos.top, l: pos.left };
    if (tracoAtual === p.t) ancoraElTraco = el;
    else if (el.isConnected) elTraco.set(p.t, el);   // o traço (curtíssimo) já terminou
  }

  function iniciarTraco(x, y, apagar, pressao) {
    garantirCanvas();
    if (!paginaH) paginaH = medirPaginaH();   // usa a medida do ciclo (evita forçar o layout da página a cada toque)
    if (posicionarJanela(false)) redesenharTudo();   // a janela do canvas precisa cobrir onde se vai riscar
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
    if (usarPressao) tracoAtual.pr = 1;   // este traço varia a espessura com a pressão
    ancoraElTraco = null;
    ancoraPend = { t: tracoAtual, x, y };
    setTimeout(resolverAncoraPendente, 0);
  }

  function pressaoValida(p) { return (typeof p === 'number' && p > 0 && p <= 1) ? p : undefined; }

  function adicionarPontoTraco(x, y, pressao) {
    if (!isDrawing || !isEnabled) return;
    const borracha = isBorracha || (tracoAtual && tracoAtual.eraser) || (penInicio && penInicio.apagar);
    if (borracha || !tracoAtual) {
      apagarPorTraco(x, y);
      redesenharTudo();
      return;
    }

    const ult = tracoAtual.points[tracoAtual.points.length - 1];
    if (Math.abs(x - ult.x) + Math.abs(y - ult.y) < 1) return;   // ignora pontos praticamente iguais
    // suaviza a pressão (evita tremida na espessura); sem leitura, repete a anterior
    const p = pressaoValida(pressao);
    const ps = p === undefined ? ult.p : (ult.p === undefined ? p : ult.p * 0.6 + p * 0.4);
    tracoAtual.points.push({ x, y, p: ps });
  }

  function finalizarTraco() {
    somParar();
    posicaoBorrachaAtual = null;
    snapshotSalvoBorrachaGesto = false;

    if (!isDrawing) return;
    isDrawing = false;

    if (tracoAtual && !tracoAtual.eraser) {
      resolverAncoraPendente();
      if (tracoAtual.points.length > 1) {
        salvarSnapshot();   // estado de antes deste traço (para o desfazer)
        if (tracoAtual.a && ancoraElTraco && ancoraElTraco.isConnected) {
          const pos = posEl(ancoraElTraco);   // o layout pode ter mudado durante o traço
          tracoAtual.a.t = pos.top; tracoAtual.a.l = pos.left;
          elTraco.set(tracoAtual, ancoraElTraco);
        }
        tracos.push(tracoAtual);
      }
    }
    tracoAtual = null;
    ancoraElTraco = null;
    redesenharTudo();
    agendarSalvamento();
  }

  // A caneta desenha pelos Pointer Events; os eventos de mouse que ela "emula" são ignorados
  function mouseDeCaneta() {
    return penId !== null || (ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 700);
  }

  document.addEventListener('mousedown', (e) => {
    // ignora o "mouse emulado" que o navegador dispara depois de um toque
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
  document.addEventListener('selectstart', (e) => { if (isEnabled) e.preventDefault(); });

  // Defesa extra contra a seleção de texto feita pela caneta (botão lateral + arrastar)
  const penRecente = () => ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 800;
  document.addEventListener('mousedown', (e) => {
    if (isEnabled && penRecente() && !isUIToque(e)) e.preventDefault();
  }, true);
  document.addEventListener('dragstart', (e) => { if (isEnabled && penRecente()) e.preventDefault(); }, true);
  document.addEventListener('selectionchange', () => {
    if (isEnabled && (penId !== null || penRecente())) {
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) { sel.removeAllRanges(); diag.sel++; atualizarDiag(); }
    }
  });

  function naZonaRolagem(x) {
    const w = document.documentElement.clientWidth || window.innerWidth, larg = w * cfg.largura / 100;
    return cfg.lado === 'esquerda' ? x <= larg : x >= w - larg;
  }

  // Tipo do último ponteiro (pen / touch / mouse), vindo dos Pointer Events, que disparam antes do touchstart.
  // Serve de reserva quando touchType não existe. Se não houver nenhuma informação, trata como dedo.
  let ultimoPonteiro = { tipo: '', t: 0, buttons: 0, apaga: false };

  // Botão lateral da S-Pen (2) ou ponta de borracha (32) pressionados = apagar, como no Samsung Notes
  function canetaApagando(e) {
    if ((e.buttons & 34) !== 0 || e.button === 2 || e.button === 5) return true;
    // O app Android esconde o botão do navegador (senão ele seleciona texto) e informa por aqui
    try { return !!(window.RabAndroid && window.RabAndroid.botao()); } catch (err) { return false; }
  }

  document.addEventListener('pointerdown', (e) => {
    ultimoPonteiro = { tipo: e.pointerType, t: Date.now(), buttons: e.buttons, apaga: e.pointerType === 'pen' && canetaApagando(e) };
    if (DIAGNOSTICO) {
      let ponte = '?';
      try { ponte = window.RabAndroid ? (window.RabAndroid.botao() ? 1 : 0) : 'sem'; } catch (err) { ponte = 'erro'; }
      diag.down++;
      diag.ult = e.pointerType + ' buttons=' + e.buttons + ' button=' + e.button + ' ponte=' + ponte +
        ' pressao=' + (typeof e.pressure === 'number' ? e.pressure.toFixed(2) : '?') + ' -> ' + (ultimoPonteiro.apaga ? 'APAGA' : 'RISCA');
      atualizarDiag();
    }
    if (e.pointerType !== 'pen') return;
    registrarDiagPonteiro(e);
    if (!isEnabled || isDrawing || isUIToque(e)) return;
    if (cfg.dedoDesenha && naZonaRolagem(e.clientX)) return;   // faixa azul: só rola
    penId = e.pointerId;
    penInicio = { t: Date.now(), x: e.clientX, y: e.clientY, apagar: ultimoPonteiro.apaga };
    iniciarTraco(e.pageX, e.pageY, ultimoPonteiro.apaga, e.pressure);
    somComecar(!!(tracoAtual && tracoAtual.eraser), e.pressure, e.pageX, e.pageY);
  }, true);

  // pointerrawupdate chega sem esperar o quadro da tela (menos atraso). O pointermove continua valendo
  // como reserva: só é ignorado enquanto o raw realmente estiver desenhando.
  let ultimoRaw = 0;
  function moverCaneta(e) {
    ultimoPonteiro.t = Date.now();
    if (penId === null || e.pointerId !== penId || !isDrawing) return false;
    const lista = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (lista.length) lista.forEach((c) => adicionarPontoTraco(c.pageX, c.pageY, c.pressure));
    else adicionarPontoTraco(e.pageX, e.pageY, e.pressure);
    processarDesenhoPendente();   // desenha na hora, sem requestAnimationFrame
    somMover(e.pageX, e.pageY, e.pressure);
    return true;
  }
  document.addEventListener('pointerrawupdate', (e) => {
    if (e.pointerType !== 'pen') return;
    if (moverCaneta(e)) { ultimoRaw = Date.now(); diag.raw++; atualizarDiag(); }
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'pen') return;
    if (Date.now() - ultimoRaw < 80) { ultimoPonteiro.t = Date.now(); return; }
    if (moverCaneta(e)) { diag.move++; atualizarDiag(); }
  }, true);

  function fimCaneta(e) {
    if (e.pointerType !== 'pen') return;
    if (e.type === 'pointercancel') diag.cancel++; else diag.up++;
    atualizarDiag();
    ultimoPonteiro.t = Date.now();
    if (penId === null || e.pointerId !== penId) return;
    penId = null;
    concluirGesto(e.clientX, e.clientY, penInicio, e.type === 'pointerup');
    penInicio = null;
  }
  document.addEventListener('pointerup', fimCaneta, true);
  document.addEventListener('pointercancel', fimCaneta, true);

  // Evita o menu de contexto / seleção que o botão lateral da caneta pode disparar
  document.addEventListener('contextmenu', (e) => {
    diag.ctx++; atualizarDiag();
    if (isEnabled && ultimoPonteiro.tipo === 'pen' && Date.now() - ultimoPonteiro.t < 1500 && !isUIToque(e)) e.preventDefault();
  }, true);

  function toqueEhCaneta(t) {
    if (t.touchType === 'stylus') return true;
    if (t.touchType === 'direct') return false;
    return Date.now() - ultimoPonteiro.t < 500 && ultimoPonteiro.tipo === 'pen';
  }

  function toqueDeveDesenhar(t) {
    if (cfg.dedoDesenha && naZonaRolagem(t.clientX)) return false; // faixa azul: só rola (dedo e caneta)
    return toqueEhCaneta(t) || cfg.dedoDesenha;
  }

  // Diagnóstico (aparece ao lado da faixa azul enquanto o popup de configuração está aberto)
  function registrarDiag(t) {
    if (!zonaEl) return;
    zonaEl.dataset.diag = (toqueEhCaneta(t) ? 'CANETA' : 'DEDO') +
      '\ntouchType: ' + (t.touchType || '?') +
      '\nponteiro: ' + (ultimoPonteiro.tipo || '?') + ' botões: ' + ultimoPonteiro.buttons +
      '\nx: ' + Math.round(t.clientX) + ' / ' + (document.documentElement.clientWidth || window.innerWidth) +
      '\n' + (toqueEhCaneta(t) && ultimoPonteiro.apaga ? 'APAGA' : toqueDeveDesenhar(t) ? 'RISCA' : 'ROLA');
  }

  function registrarDiagPonteiro(e) {
    if (!zonaEl) return;
    zonaEl.dataset.diag = 'CANETA (pointer)\nbotões: ' + e.buttons + ' | button: ' + e.button +
      '\nx: ' + Math.round(e.clientX) + ' / ' + (document.documentElement.clientWidth || window.innerWidth) +
      '\n' + (canetaApagando(e) ? 'APAGA' : 'RISCA');
  }

  function acharToque(lista) {
    for (let i = 0; i < lista.length; i++) {
      if (lista[i].identifier === touchIdDesenho) return lista[i];
    }
    return null;
  }

  document.addEventListener('touchstart', (e) => {
    if (DIAGNOSTICO && e.touches && e.touches[0]) { diag.touch = (e.touches[0].touchType || '?') + ' x' + e.touches.length; atualizarDiag(); }
    ultimoToque = Date.now();
    if (e.changedTouches[0]) registrarDiag(e.changedTouches[0]);
    if (!isEnabled || isUIToque(e)) return;
    if (penId !== null) { e.preventDefault(); return; }   // caneta riscando: ignora palma e dedos extras
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (toqueEhCaneta(t)) {
        // A caneta desenha pelos Pointer Events; aqui só bloqueamos a rolagem e o clique nativo
        if (!(cfg.dedoDesenha && naZonaRolagem(t.clientX))) e.preventDefault();
        return;
      }
    }
    if (isDrawing) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (toqueDeveDesenhar(t)) {
        // Bloqueia a rolagem já no primeiro contato (senão a página começa a rolar junto com o traço).
        // Um toque simples é devolvido à página como clique em fimToque().
        e.preventDefault();
        touchIdDesenho = t.identifier;
        touchInicio = { t: Date.now(), x: t.clientX, y: t.clientY };
        iniciarTraco(t.pageX, t.pageY);
        return;
      }
    }
    // dedo fora de "desenhar": não faz preventDefault, então a página rola normalmente
  }, { passive: false, capture: true });

  document.addEventListener('touchmove', (e) => {
    if (!isEnabled || !isDrawing || touchIdDesenho === null) return;
    const t = acharToque(e.touches);
    if (!t) return;
    e.preventDefault();
    adicionarPontoTraco(t.pageX, t.pageY);
    processarDesenhoPendente();
  }, { passive: false, capture: true });

  // Elementos em que um toque simples da caneta vale como clique
  const CLICAVEL_SEL = 'a[href], button, input, select, textarea, label, summary, ' +
    '[role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="radio"], ' +
    '[role="switch"], [role="menuitem"], [role="option"]';

  function elementoClicavel(cx, cy) {
    const el = document.elementFromPoint(cx, cy);
    return el && !el.closest('.rab-wrapper, #rab-wrapper-float, .rab-popup') && el.closest(CLICAVEL_SEL) ? el : null;
  }

  // Como o toque inicial é bloqueado, o navegador não gera o clique: simulamos um clique normal
  function clicarEm(cx, cy) {
    const el = elementoClicavel(cx, cy);
    if (!el) return;
    ['mousedown', 'mouseup', 'click'].forEach((tipo) => {
      el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy }));
    });
  }

  // Maior distância entre o início do traço e qualquer ponto dele.
  // (Não dá para comparar só início e fim: num "o" o lápis volta ao ponto de partida.)
  function extensaoTraco(pts) {
    const p0 = pts[0];
    let m = 0;
    for (const p of pts) m = Math.max(m, Math.hypot(p.x - p0.x, p.y - p0.y));
    return m;
  }

  // Fim de um gesto de desenho (dedo ou caneta).
  // Toque curto e parado em botão/link/alternativa = clique; em qualquer outro lugar vira um pontinho.
  function concluirGesto(cx, cy, inicio, normal) {
    const toque = normal && inicio && tracoAtual &&
      Date.now() - inicio.t < 450 && extensaoTraco(tracoAtual.points) < 8;
    if (toque && !inicio.apagar && elementoClicavel(cx, cy)) {
      tracoAtual.points = tracoAtual.points.slice(0, 1);   // não deixa risquinho: finalizarTraco descarta
      finalizarTraco();
      redesenharTudo();                                    // apaga o pontinho desenhado ao vivo
      clicarEm(cx, cy);
    } else if (toque && tracoAtual.points.length === 1) {
      const p = tracoAtual.points[0];                      // ponto (pingo do "i", ponto final)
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

  /* Faixa visual da área "só rola" */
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
    zonaEl.classList.toggle('rab-zona-diag', !!document.querySelector('.rab-popup-cfg.rab-open'));
    zonaEl.dataset.lado = cfg.lado;
    if (!mostrar) return;
    zonaEl.style.width = cfg.largura + 'vw';
    zonaEl.style.left  = cfg.lado === 'esquerda' ? '0' : 'auto';
    zonaEl.style.right = cfg.lado === 'direita'  ? '0' : 'auto';
  }
  function sincronizarCfgUI() {
    document.querySelectorAll('.rab-seg-dedo').forEach(el => el.classList.toggle('rab-sel', cfg.dedoDesenha));
    document.querySelectorAll('.rab-seg-lado').forEach(el => el.classList.toggle('rab-sel', el.dataset.lado === cfg.lado));
    document.querySelectorAll('.rab-zslider').forEach(el => { el.value = cfg.largura; });
    document.querySelectorAll('.rab-zval').forEach(el => { el.textContent = cfg.largura + '%'; });
    atualizarZona();
  }

  /* ==========================================
   * 4. INTERFACE GRÁFICA OTIMIZADA (UI)
   * ========================================== */
  const CORES = [
    { hex: '#e74c3c', nome: 'Vermelho' },
    { hex: '#27ae60', nome: 'Verde'    },
    { hex: '#2980b9', nome: 'Azul'     },
  ];

  const SVG_CACHE = {};

  function getSVGIcon(name, pathData) {
    if (!SVG_CACHE[name]) {
      const str = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${pathData}</svg>`;
      SVG_CACHE[name] = new DOMParser().parseFromString(str, 'image/svg+xml').documentElement;
    }
    return SVG_CACHE[name].cloneNode(true);
  }

  function criarBotoes(tipo) {
    const wrap = document.createElement(tipo === 'float' ? 'div' : 'span');
    if (tipo === 'float') wrap.id = 'rab-wrapper-float';
    else wrap.className = 'rab-wrapper' + (tipo === 'topo' ? ' rab-wrapper-topo' : '');

    const BASE = 'rab-btn';

    // 1. Botão Toggle
    const btnT = document.createElement('button');
    btnT.className = BASE + ' rab-btn-toggle';
    btnT.title = 'Ativar Rabisco (Alt+R)';
    btnT.appendChild(getSVGIcon('caneta', `<path d='M12 20h9'/><path d='M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'/>`));

    const miniDot = document.createElement('span');
    miniDot.className = 'rab-mini-dot';
    miniDot.style.background = color;
    btnT.appendChild(miniDot);

    // 2. Popup Cores e Espessura
    const popup = document.createElement('div');
    popup.className = 'rab-popup';

    const rowCores = document.createElement('div');
    rowCores.className = 'rab-pop-row';
    CORES.forEach(({ hex, nome }) => {
      const dot = document.createElement('div');
      dot.className = 'rab-dot' + (hex === color ? ' rab-sel' : '');
      dot.dataset.hex = hex;
      dot.style.background = hex; dot.title = nome;
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        color = hex;
        setAtivo(true); setBorracha(false);   // setAtivo/setBorracha sincronizam todos os conjuntos de botões
        document.querySelectorAll('.rab-popup').forEach(p => p.classList.remove('rab-open'));
      });
      rowCores.appendChild(dot);
    });
    popup.appendChild(rowCores);

    const rowEsp = document.createElement('div');
    rowEsp.className = 'rab-pop-row';
    const spanEsp = document.createElement('span');
    spanEsp.textContent = 'Esp:';
    rowEsp.appendChild(spanEsp);

    const slider = document.createElement('input');
    slider.type = 'range'; slider.className = 'rab-slider';
    slider.min = 1; slider.max = 26; slider.value = lineWidth;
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
      if (popup.classList.contains('rab-open')) { popup.classList.remove('rab-open'); return; }
      setAtivo(!isEnabled);
    });
    // Popup de cores: clique direito (PC) ou toque longo (celular)
    let lpTimer = null, lpTime = 0;
    const abrirPopup = () => {
      lpTime = Date.now();
      document.querySelectorAll('.rab-popup').forEach(p => { if(p !== popup) p.classList.remove('rab-open') });
      popup.classList.toggle('rab-open');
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

    // 3. Botões Adicionais
    const btnB = document.createElement('button');
    btnB.className = BASE + ' rab-btn-borracha';
    btnB.title = 'Borracha';
    btnB.appendChild(getSVGIcon('borracha', `<path d='m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21'/><path d='M22 21H7'/><path d='m5 11 9 9'/>`));
    btnB.addEventListener('click', (e) => {
      e.stopPropagation();
      const novo = !isBorracha;
      setBorracha(novo);
      if (novo && !isEnabled) setAtivo(true);
    });

      const btnD = document.createElement('button');
      btnD.className = BASE + ' rab-btn-desfazer';
      btnD.title = 'Desfazer (Alt+Z)';
      btnD.appendChild(getSVGIcon('desfazer', `<path d='M3 7v6h6'/><path d='M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'/>`));
      btnD.addEventListener('click', (e) => { e.stopPropagation(); desfazer(); });

      const btnL = document.createElement('button');
      btnL.className = BASE + ' rab-btn-limpar';
      btnL.title = 'Apagar tudo';
      btnL.appendChild(getSVGIcon('lixeira', `<polyline points='3 6 5 6 21 6'/><path d='M19 6l-1 14H6L5 6'/><path d='M10 11v6'/><path d='M14 11v6'/><path d='M9 6V4h6v2'/>`));
      btnL.addEventListener('click', (e) => {
        e.stopPropagation();
        salvarSnapshot();
        tracos = [];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        agendarSalvamento();
      });

      wrap.appendChild(btnT);
      const btnS = document.createElement('button');
      btnS.className = BASE + ' rab-btn-som';

      btnS.addEventListener('click', (e) => {
        e.stopPropagation();
        somLigado = !somLigado;
        try { localStorage.setItem('rabisco_som_v1', somLigado ? '1' : '0'); } catch (err) {}
        if (somLigado) {
          const c = somInit();                       // o toque no botão libera o áudio do navegador
          if (c && c.state !== 'running') { try { c.resume(); } catch (err) {} }
        } else somParar();
        aplicarEstado(document);
      });

      wrap.appendChild(btnB);
      wrap.appendChild(btnS);
      wrap.appendChild(btnD);
      wrap.appendChild(btnL);

      aplicarEstado(wrap);   // botão novo já nasce igual aos outros
      return wrap;
  }

  // Aplica o estado atual (ligado, borracha, cor, espessura) a todos os botões dentro de `raiz`.
  // É chamada ao mudar o estado e quando um conjunto de botões é criado, para os três ficarem iguais.
  function aplicarEstado(raiz) {
    raiz.querySelectorAll('.rab-btn-toggle').forEach(btn => {
      btn.classList.toggle('rab-on', isEnabled);
      if (isEnabled) {
        btn.style.setProperty('background-color', color, 'important');
        btn.style.setProperty('border-color', color, 'important');
      } else {
        btn.style.removeProperty('background-color');
        btn.style.removeProperty('border-color');
      }
    });
    raiz.querySelectorAll('.rab-btn-borracha').forEach(btn => btn.classList.toggle('rab-on', isBorracha));
    raiz.querySelectorAll('.rab-btn-som').forEach(btn => {
      btn.classList.toggle('rab-mudo', !somLigado);
      btn.title = somLigado ? 'Som do risco: ligado (toque para silenciar)' : 'Som do risco: mudo (toque para ligar)';
      const icone = somLigado
        ? getSVGIcon('som-on', `<path d='M11 5L6 9H2v6h4l5 4z'/><path d='M15.5 8.5a5 5 0 0 1 0 7'/><path d='M19 5a9 9 0 0 1 0 14'/>`)
        : getSVGIcon('som-off', `<path d='M11 5L6 9H2v6h4l5 4z'/><line x1='22' y1='9' x2='16' y2='15'/><line x1='16' y1='9' x2='22' y2='15'/>`);
      const antigo = btn.querySelector(':scope > svg');
      if (antigo) antigo.replaceWith(icone); else btn.prepend(icone);
    });
    raiz.querySelectorAll('.rab-mini-dot').forEach(md => { md.style.background = color; });
    raiz.querySelectorAll('.rab-dot').forEach(d => d.classList.toggle('rab-sel', d.dataset.hex === color));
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
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(storageKey(), JSON.stringify(tracos)); } catch(e) {}
    }, SAVE_DELAY);
  }
  function carregarTracos() {
    try {
      let d = localStorage.getItem(storageKey());
      if (!d) return;
      tracos = JSON.parse(d);
      ancoraTopo = getAncoraTop();
      if (alinharTracos()) agendarSalvamento();
      paginaH = medirPaginaH();
      posicionarJanela(true);
      redesenharTudo();
    } catch(e) { tracos = []; }
  }

  /* ==========================================
   * 6. CICLO DE POSICIONAMENTO E INJEÇÃO
   * ========================================== */
  let ajusteTimer;
  function verificarDeslocamento() {
    ajustarERedesenhar();
  }

  document.addEventListener('click', (e) => {
    document.querySelectorAll('.rab-popup').forEach(p => p.classList.remove('rab-open'));
    atualizarZona();
    if (e.target.closest('button, a, [role="button"], [role="tab"]')) {
      // abas/comentários carregam aos poucos: confere logo e de novo mais tarde
      clearTimeout(ajusteTimer);
      ajusteTimer = setTimeout(verificarDeslocamento, 300);
      setTimeout(verificarDeslocamento, 1500);
      setTimeout(verificarDeslocamento, 4000);
    }
  });

  window.addEventListener('resize', () => {
    clearTimeout(ajusteTimer);
    ajusteTimer = setTimeout(() => { if (!isDrawing) ajustarERedesenhar(); }, 300);
  });

  function getQuestaoId() {
    const card = document.querySelector(CARD_SEL);
    if (!card) return null;
    // link "Q4428075" no cabeçalho da questão
    const a = card.querySelector('a[href*="/questoes-de-concursos/questoes/"]');
    let m = a && a.textContent.match(/Q(\d{4,})/);
    if (m) return m[1];
    m = card.textContent.match(/\bQ(\d{6,8})\b/);
    return m ? m[1] : null;
  }

  let questaoIdAtual = null;

  // Detecta troca de questão (SPA: a página não recarrega) e apaga o rabisco da anterior
  function verificarTroca() {
    const novoId = getQuestaoId();
    if (!novoId || novoId === questaoIdAtual) return;
    const antigo = questaoIdAtual;
    clearTimeout(saveTimer);
    isDrawing = false; tracoAtual = null;
    if (antigo !== null) {
      if (APAGAR_SALVO_AO_TROCAR) { try { localStorage.removeItem(chave(antigo)); } catch (e) {} }
      tracos = []; historico = [];
      limparCanvas();
    }
    questaoIdAtual = novoId;
    ancora = encontrarAncora();
    ancoraTopo = getAncoraTop();
    carregarTracos();   // rabisco salvo da NOVA questão (vazio se APAGAR_SALVO_AO_TROCAR)
  }

  setTimeout(() => { if (somLigado) somInit(); }, 1500);

  function iniciarCicloSeguro() {
    setInterval(() => {
      verificarTroca();
      garantirCanvas();
      if (window.__rabAplicarCss) window.__rabAplicarCss();   // recoloca o <style> se o site o removeu

      if (document.querySelector(CARD_SEL)) injetar();   // idempotente: recoloca os botões se o React recriar o card

      atualizarZona();
      if ((tracos.length || isEnabled) && !isDrawing) ajustarERedesenhar();

      const floatMenu = document.getElementById('rab-wrapper-float');
      if (floatMenu) {
        const container = document.querySelector(CARD_SEL);
        if (container && container.offsetHeight > 0) {
          floatMenu.classList.add('rab-show');
          // A "tesoura" (descartar alternativa) fica colada na esquerda do card, então a barra
          // precisa terminar bem antes dele. Se não houver espaço, usa botões menores.
          const cardLeft = container.getBoundingClientRect().left;
          floatMenu.classList.remove('rab-compact');
          let w = floatMenu.offsetWidth || 54;
          if (cardLeft - w - FLOAT_FOLGA < 4) {
            floatMenu.classList.add('rab-compact');
            w = floatMenu.offsetWidth || 38;
          }
          const calcLeft = Math.max(4, cardLeft - w - FLOAT_FOLGA) + 'px';
          if (calcLeft !== lastFloatLeft) {
            floatMenu.style.left = calcLeft;
            lastFloatLeft = calcLeft;
          }
        } else {
          floatMenu.classList.remove('rab-show');
        }
      }
    }, 800);
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'r') setAtivo(!isEnabled);
    if (e.altKey && e.key.toLowerCase() === 'z') desfazer();
    // setas do site trocam de questão: confere logo depois
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { setTimeout(verificarTroca, 300); setTimeout(verificarTroca, 1200); }
  });

  function injetar() {
    const card = document.querySelector(CARD_SEL);
    if (!card) return;

    // (1) linha de ações: entre "Responder" e "Reportar Erro"
    const ref = card.querySelector('[data-e2e="question-submit-btn"], [aria-label="Reportar Erro"]');
    const grupo = ref && ref.closest('div.w-full');
    const linha = grupo && grupo.parentElement;
    if (linha && !linha.querySelector(':scope > .rab-wrapper')) {
      const w = criarBotoes('inline');
      w.style.order = '2';
      linha.appendChild(w);
    }

    // (2) cabeçalho: ao lado do número/ID da questão e do breadcrumb
    const link = card.querySelector('a[href*="/questoes-de-concursos/questoes/"]');
    const topo = link && link.closest('.print-hidden');
    if (topo && !topo.querySelector(':scope > .rab-wrapper')) {
      topo.appendChild(criarBotoes('topo'));
    }

    // (3) menu flutuante lateral
    if (!document.getElementById('rab-wrapper-float')) {
      document.body.appendChild(criarBotoes('float'));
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
    verificarTroca();   // define a questão atual e carrega o rabisco dela (se a página já renderizou)
    setAtivo(true);     // rabisco ligado por padrão
    iniciarCicloSeguro();

    // Reage na hora a mudanças de tamanho da página e ao fim do carregamento de imagens
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (tracos.length || isEnabled) agendarVerificacao(100); });
      ro.observe(document.body);
      ro.observe(document.documentElement);
    }
    document.addEventListener('load', (e) => {
      if ((tracos.length || isEnabled) && e.target && e.target.tagName === 'IMG') agendarVerificacao(100);
    }, true);

    // Rolagem: só move a janela do canvas quando a tela se aproxima da borda dela
    let scrollPendente = false;
    window.addEventListener('scroll', () => {
      if (scrollPendente || isDrawing) return;
      scrollPendente = true;
      requestAnimationFrame(() => {
        scrollPendente = false;
        if (posicionarJanela(false)) redesenharTudo();
      });
    }, { passive: true });

    console.log('⚡ Rabiscador QConcursos 9.0');
})();