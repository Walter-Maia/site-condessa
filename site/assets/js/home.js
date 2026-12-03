/* Home: liga/encerra a abertura e cuida da escolha Studio | Shop.
   A coreografia está no CSS; aqui ligamos, medimos onde o C precisa chegar
   (o selo da escolha), encerramos e limpamos. */
(function () {
  'use strict';

  var raiz = document.documentElement;
  var comFx = raiz.classList.contains('fx');

  /* ---------- Abertura ---------- */
  var intro = document.getElementById('intro');
  var SAIDA_NATURAL = 3250; // ms: as portas começam a abrir (o selo já está formado)
  var DURACAO_SAIDA = 800;  // ms: portas abertas; a abertura sai por cima do selo de verdade
  var C_NO_LUGAR = 2850;    // ms: antes disso, pular faz fade (o C ainda não chegou ao selo)
  var TRAVA = 5200;

  if (intro && raiz.classList.contains('intro-active')) {
    var encerrada = false;
    var timers = [];
    var inicio = 0;

    try { sessionStorage.setItem('condessa-intro', '1'); } catch (e) { /* storage bloqueado */ }

    /* O C sai do CONDESSA e para exatamente sobre o C do selo: mesma posição e mesmo
       tamanho. medir() grava onde fica o selo (disco e linha dourada usam --s-*) e
       devolve o transform final do C, medido com o C na posição de origem. */
    var cIntro = intro.querySelector('.intro__c');
    var animC = null;
    var cPartiu = false;
    var px = function (n) { return n.toFixed(2) + 'px'; };

    var medir = function () {
      if (!intro || !cIntro) return '';
      var selo = document.querySelector('.escolha .selo');
      var alvo = selo && selo.querySelector('span');
      if (!alvo) return '';
      if (animC) { animC.cancel(); animC = null; }
      cIntro.style.transform = '';
      var rc = cIntro.getBoundingClientRect();
      var ra = alvo.getBoundingClientRect();
      var rs = selo.getBoundingClientRect();
      var fc = parseFloat(getComputedStyle(cIntro).fontSize) || 1;
      var fa = parseFloat(getComputedStyle(alvo).fontSize) || 1;
      intro.style.setProperty('--s-x', px(rs.left + rs.width / 2));
      intro.style.setProperty('--s-y', px(rs.top + rs.height / 2));
      intro.style.setProperty('--s-d', px(rs.width));
      var fim = 'translate(' + px(ra.left + ra.width / 2 - (rc.left + rc.width / 2)) + ', ' +
        px(ra.top + ra.height / 2 - (rc.top + rc.height / 2)) + ') scale(' + (fa / fc).toFixed(4) + ')';
      if (cPartiu) cIntro.style.transform = fim; // a tela mudou depois da partida: o C já fica no lugar novo
      return fim;
    };

    var moverC = function () {
      var fim = medir();
      cPartiu = true;
      if (!fim) return;
      if (!cIntro.animate) { cIntro.style.transform = fim; return; }
      cIntro.style.transform = '';
      animC = cIntro.animate([{ transform: 'translate(0px, 0px) scale(1)' }, { transform: fim }],
        { duration: 850, easing: 'cubic-bezier(0.65, 0, 0.25, 1)', fill: 'forwards' });
    };

    var aoRedimensionar = function () { medir(); };

    var remover = function () {
      if (intro && intro.parentNode) intro.parentNode.removeChild(intro);
      intro = null;
      window.removeEventListener('resize', aoRedimensionar);
    };

    // modo: 'natural' (portas abrem), 'rapido' (fade curto), 'ja' (sai na hora)
    var finalizar = function (modo) {
      if (encerrada) return;
      encerrada = true;
      timers.forEach(clearTimeout);
      raiz.classList.remove('intro-trava'); // devolve a rolagem no início da saída
      document.removeEventListener('keydown', aoTeclar, true);
      document.removeEventListener('visibilitychange', aoOcultar);
      if (!intro) return;
      if (modo === 'natural') {
        intro.classList.add('is-saindo');
        setTimeout(remover, DURACAO_SAIDA);
      } else {
        raiz.classList.add('intro-pulada'); // o conteúdo da home entra sem esperar o roteiro
        if (modo === 'rapido') {
          intro.classList.add('is-pulando');
          setTimeout(remover, 360);
        } else {
          remover();
        }
      }
    };

    // Pular: depois que o C chegou ao selo, as portas abrem normalmente; antes, fade curto.
    var pular = function () {
      finalizar(inicio && Date.now() - inicio >= C_NO_LUGAR ? 'natural' : 'rapido');
    };
    var aoTeclar = function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Tab' || ev.key === 'Enter') pular();
    };
    var aoOcultar = function () {
      if (document.hidden) finalizar('ja');
    };

    document.addEventListener('keydown', aoTeclar, true);
    document.addEventListener('visibilitychange', aoOcultar);
    intro.addEventListener('pointerdown', pular);
    window.addEventListener('resize', aoRedimensionar);

    // Depois da abertura, o hover das portas só vale quando o mouse se mexe de verdade
    // (home.css: .aguarda-ponteiro). Com o cursor parado sobre uma porta, o selo sairia
    // do centro enquanto o C da abertura ainda está lá. Eventos durante a abertura e
    // tremidas de poucos pixels não contam.
    var escolhaIntro = document.getElementById('escolha');
    if (escolhaIntro) {
      escolhaIntro.classList.add('aguarda-ponteiro');
      var base = null;
      var liberarHover = function (ev) {
        if (intro) { base = null; return; }
        if (!base) { base = { x: ev.clientX, y: ev.clientY }; return; }
        if (Math.abs(ev.clientX - base.x) + Math.abs(ev.clientY - base.y) < 4) return;
        escolhaIntro.classList.remove('aguarda-ponteiro');
        document.removeEventListener('pointermove', liberarHover);
      };
      document.addEventListener('pointermove', liberarHover, { passive: true });
    }

    var ligado = false;
    var ligar = function () {
      if (ligado || !intro) return;
      ligado = true;
      medir();
      inicio = Date.now();
      intro.classList.add('is-playing');
      // o C parte medido na hora: fonte, layout e tamanho da tela já são os de verdade
      timers.push(setTimeout(moverC, 2000));
      timers.push(setTimeout(function () { finalizar('natural'); }, SAIDA_NATURAL));
      timers.push(setTimeout(function () { finalizar('ja'); }, TRAVA));
    };

    // Duas oportunidades de pintura antes de animar; reserva para abas sem rAF.
    try {
      requestAnimationFrame(function () { requestAnimationFrame(ligar); });
    } catch (e) { /* segue pela reserva */ }
    setTimeout(ligar, 250);
    window.addEventListener('error', function () { finalizar('ja'); });
  }

  /* ---------- Escolha ---------- */
  var escolha = document.getElementById('escolha');
  if (!escolha) return;

  // Paralaxe leve seguindo o ponteiro (somente mouse/trackpad).
  var podeHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (comFx && podeHover) {
    var alvoX = 0, alvoY = 0, x = 0, y = 0, rodando = false;
    var passo = function () {
      x += (alvoX - x) * 0.08;
      y += (alvoY - y) * 0.08;
      escolha.style.setProperty('--mx', x.toFixed(4));
      escolha.style.setProperty('--my', y.toFixed(4));
      if (Math.abs(alvoX - x) > 0.002 || Math.abs(alvoY - y) > 0.002) {
        requestAnimationFrame(passo);
      } else {
        rodando = false;
      }
    };
    escolha.addEventListener('pointermove', function (ev) {
      var r = escolha.getBoundingClientRect();
      alvoX = (ev.clientX - r.left) / r.width * 2 - 1;
      alvoY = (ev.clientY - r.top) / r.height * 2 - 1;
      if (!rodando) { rodando = true; requestAnimationFrame(passo); }
    });
    escolha.addEventListener('pointerleave', function () {
      alvoX = 0; alvoY = 0;
      if (!rodando) { rodando = true; requestAnimationFrame(passo); }
    });
  }

  /* "Entrar": a porta escolhida ocupa a tela, a foto assenta no enquadramento
     da abertura do destino e só então navegamos.
     - Com View Transitions entre páginas, o navegador leva a foto até o lugar
       dela no Studio ou no Shop (nomes "cena" e "marca" em base.css/home.css).
     - Sem elas: o Studio abre na mesma foto (passagem contínua); o Shop passa
       por um véu creme, para não haver corte seco entre foto e página clara.
     O destino sabe que veio daqui pela marca em sessionStorage. */
  var temVT = 'CSSViewTransitionRule' in window;
  var EXPANDE = 640; // ms: a porta ocupa a tela (home.css: 0.66s)
  var VEU = 300;     // ms: véu creme do caminho sem View Transitions
  var portas = escolha.querySelectorAll('[data-porta]');
  var saindo = false;

  Array.prototype.forEach.call(portas, function (porta) {
    porta.addEventListener('click', function (ev) {
      if (!comFx || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      if (saindo) return;
      saindo = true;
      var destino = porta.href;
      var paraShop = porta.classList.contains('porta--shop');
      try { sessionStorage.setItem('condessa-vem-da-home', '1'); } catch (e) { /* segue sem a marca */ }
      porta.classList.add('is-escolhida');
      escolha.classList.add('is-saindo');
      var ir = function () { window.location.href = destino; };
      if (temVT || !paraShop) {
        setTimeout(ir, EXPANDE);
      } else {
        setTimeout(function () { escolha.classList.add('is-veu'); }, EXPANDE - 80);
        setTimeout(ir, EXPANDE - 80 + VEU);
      }
    });
  });

  // Voltar pelo histórico (bfcache) devolve a home ao estado inicial.
  window.addEventListener('pageshow', function (ev) {
    saindo = false;
    escolha.classList.remove('is-saindo', 'is-veu');
    Array.prototype.forEach.call(portas, function (p) { p.classList.remove('is-escolhida'); });
    if (ev.persisted) { try { sessionStorage.removeItem('condessa-vem-da-home'); } catch (e) { /* idem */ } }
  });

  // Folhas e scripts das duas páginas no cache enquanto a pessoa escolhe.
  var adiantar = function () {
    ['assets/css/studio.css?v=21', 'assets/css/shop.css?v=23', 'assets/css/chat.css?v=21',
      'assets/js/studio.js?v=21', 'assets/js/catalogo.js?v=23', 'assets/js/shop.js?v=23', 'assets/js/chat.js?v=23'].forEach(function (href) {
      var l = document.createElement('link');
      l.rel = 'prefetch';
      l.href = href;
      document.head.appendChild(l);
    });
  };
  var quandoOcioso = window.requestIdleCallback || function (fn) { return setTimeout(fn, 1200); };
  window.addEventListener('load', function () { quandoOcioso(adiantar); });
})();
