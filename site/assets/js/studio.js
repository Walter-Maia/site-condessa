/* Studio: menu, links de agendamento, câmera da entrada e salas na rolagem.

   Regras de desempenho deste arquivo:
   - um único requestAnimationFrame por quadro, disparado pela rolagem;
   - posições das seções ficam em cache (medidas só quando o layout muda),
     então rolar não força o navegador a recalcular layout;
   - só transform e opacity são escritos, direto no elemento animado e apenas
     quando o valor muda (nada de variáveis CSS em contêineres);
   - as fotos de fundo são decodificadas antes de a sala chegar à tela;
   - os clipes dos cartões só são baixados quando vão tocar. */
(function () {
  'use strict';

  var raiz = document.documentElement;
  var comFx = raiz.classList.contains('fx');
  var topo = document.getElementById('topo');
  var todos = function (sel, base) { return Array.prototype.slice.call((base || document).querySelectorAll(sel)); };
  var limitar = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var faixa = function (p, a, b) { return limitar((p - a) / (b - a), 0, 1); };
  var suave = function (t) { return t * t * (3 - 2 * t); };

  /* ---------- Links do WhatsApp com o nome do procedimento ---------- */
  todos('a[data-zap]').forEach(function (a) {
    var nome = a.getAttribute('data-zap');
    if (!nome) return;
    try {
      var u = new URL(a.href);
      u.searchParams.set('text', 'Olá! Vim pelo site e gostaria de saber mais sobre ' + nome + '.');
      a.href = u.toString();
    } catch (e) { /* mantém o link padrão */ }
  });

  /* ---------- Menu em tela cheia ---------- */
  var menu = document.getElementById('menu');
  var abrir = document.getElementById('abrir-menu');
  var fechar = document.getElementById('fechar-menu');

  var definirMenu = function (aberto) {
    if (!menu) return;
    menu.classList.toggle('is-aberto', aberto);
    abrir.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    raiz.style.overflow = aberto ? 'hidden' : '';
    if (aberto) { fechar.focus(); } else { abrir.focus(); }
  };

  if (menu && abrir && fechar) {
    abrir.addEventListener('click', function () { definirMenu(true); });
    fechar.addEventListener('click', function () { definirMenu(false); });
    menu.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('a')) {
        menu.classList.remove('is-aberto');
        abrir.setAttribute('aria-expanded', 'false');
        raiz.style.overflow = '';
      }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && menu.classList.contains('is-aberto')) definirMenu(false);
    });
    window.matchMedia('(min-width: 900px)').addEventListener('change', function (m) {
      if (m.matches && menu.classList.contains('is-aberto')) definirMenu(false);
    });
  }

  /* ---------- Revelar ao rolar ---------- */
  var itens = todos('[data-revelar]');
  if (comFx && 'IntersectionObserver' in window) {
    var alturaJanela = window.innerHeight;
    // O que já está na tela nasce pronto; só o que está abaixo da dobra é armado.
    itens.forEach(function (el) {
      if (el.getBoundingClientRect().top < alturaJanela * 0.92) el.classList.add('is-visivel');
    });
    raiz.classList.add('revelar-armado');
    var obsRevelar = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visivel');
          obsRevelar.unobserve(e.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    itens.forEach(function (el) { if (!el.classList.contains('is-visivel')) obsRevelar.observe(el); });
  }

  /* ---------- Rolagem ---------- */
  var entrada = document.getElementById('entrada');
  var cam = entrada && entrada.querySelector('.entrada__cam');
  var camImg = cam && cam.querySelector('img');
  var veuEntrada = entrada && entrada.querySelector('.entrada__veu');
  var sombra = entrada && entrada.querySelector('.entrada__sombra');
  var txt = entrada && entrada.querySelector('.entrada__txt');
  var role = entrada && entrada.querySelector('.entrada__role');
  var progresso = topo && topo.querySelector('.topo__progresso');
  var mapa = document.getElementById('mapa');
  var linksMapa = mapa ? todos('a', mapa) : [];
  var retrato = window.matchMedia('(orientation: portrait)');

  var salas = todos('.sala').map(function (el) {
    return {
      el: el,
      img: el.querySelector('.sala__fundo img'),
      veu: el.querySelector('.sala__veu'),
      luz: el.querySelector('.sala__luz'),
      topo: 0, altura: 0,
      perto: false, pedida: false,
      zoom: '', brilho: '', penumbra: ''
    };
  });

  var vh = window.innerHeight;
  var m = { eTopo: 0, eAlt: 0, total: 1 };   // medidas em cache
  var sujo = true;                           // layout mudou: medir de novo no próximo quadro
  var alvo = 0;                              // progresso da entrada medido na rolagem
  var atual = -1;                            // progresso suavizado que vai para a tela
  var ultimoQuadro = 0;
  var agendado = false;
  var eraSolido = null;
  var ult = {};                              // últimos valores escritos (evita escrita repetida)

  var escrever = function (el, prop, valor, chave) {
    if (!el || ult[chave] === valor) return;
    ult[chave] = valor;
    el.style[prop] = valor;
  };

  var medir = function () {
    sujo = false;
    vh = window.innerHeight;
    var y = window.pageYOffset;
    if (entrada) {
      var r = entrada.getBoundingClientRect();
      m.eTopo = r.top + y;
      m.eAlt = r.height;
    }
    salas.forEach(function (s) {
      var rs = s.el.getBoundingClientRect();
      s.topo = rs.top + y;
      s.altura = rs.height;
    });
    m.total = Math.max(1, raiz.scrollHeight - vh);
  };

  // Ponto de fuga da câmera (a porta) em px, sobre o recorte real da imagem (object-fit: cover).
  var ajustarFoco = function () {
    if (!cam || !camImg) return;
    var sufixo = retrato.matches ? 'v' : '';
    var fx = parseFloat(cam.getAttribute('data-foco-x' + sufixo)) || 0.5;
    var fy = parseFloat(cam.getAttribute('data-foco-y' + sufixo)) || 0.5;
    var bw = cam.clientWidth, bh = cam.clientHeight;
    var iw = camImg.naturalWidth || 16, ih = camImg.naturalHeight || 9;
    var s = Math.max(bw / iw, bh / ih);
    var x = (bw - iw * s) / 2 + fx * iw * s;
    var y = (bh - ih * s) / 2 + fy * ih * s;
    cam.style.transformOrigin = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
  };

  // Entrada: a câmera se aproxima da porta e o site sobe por cima (sem cena intermediária).
  var pintarEntrada = function (p) {
    var escala = Math.pow(2.2, Math.pow(p, 1.05));
    var texto = 1 - faixa(p, 0, 0.16);
    var escuro = suave(faixa(p, 0.28, 1)) * 0.5;
    escrever(cam, 'transform', 'scale(' + escala.toFixed(4) + ')', 'cam');
    escrever(txt, 'opacity', texto.toFixed(3), 'txtO');
    escrever(txt, 'transform', 'translate3d(0,' + ((1 - texto) * -30).toFixed(1) + 'px,0)', 'txtT');
    // o botão de agendar some junto com o texto: invisível, não pode receber clique
    escrever(txt, 'pointerEvents', texto < 0.4 ? 'none' : '', 'txtP');
    escrever(veuEntrada, 'opacity', texto.toFixed(3), 'veu');
    escrever(role, 'opacity', texto.toFixed(3), 'role');
    escrever(sombra, 'opacity', escuro.toFixed(3), 'sombra');
  };

  var pedirImagem = function (s) {
    if (s.pedida || !s.img) return;
    s.pedida = true;
    s.img.loading = 'eager';
    if (s.img.decode) s.img.decode().catch(function () { /* decodifica na pintura, como antes */ });
  };

  var quadro = function () {
    agendado = false;
    if (sujo) medir();
    var y = window.pageYOffset;

    // -- cabeçalho --
    if (topo) {
      var limite = comFx ? m.eTopo + m.eAlt - vh - 90 : vh * 0.5;
      var solido = y > limite;
      if (solido !== eraSolido) { eraSolido = solido; topo.classList.toggle('is-solido', solido); }
      escrever(progresso, 'transform', 'scaleX(' + limitar(y / m.total, 0, 1).toFixed(4) + ')', 'prog');
    }

    if (!comFx) return;

    // -- entrada --
    if (entrada && cam) {
      var dentroEntrada = y < m.eTopo + m.eAlt;
      if (dentroEntrada !== ult.entradaOn) {
        ult.entradaOn = dentroEntrada;
        entrada.classList.toggle('is-fora', !dentroEntrada);
      }
      if (dentroEntrada) {
        var curso = m.eAlt - vh;
        alvo = curso > 0 ? limitar((y - m.eTopo) / curso, 0, 1) : 0;
        // Suavização por tempo (não por quadro): igual em 60 Hz, 120 Hz ou com quadros perdidos.
        var agora = performance.now();
        var dt = agora - ultimoQuadro;
        ultimoQuadro = agora;
        if (atual < 0 || dt > 180) atual = alvo;
        else atual += (alvo - atual) * (1 - Math.exp(-dt / 90));
        if (Math.abs(alvo - atual) < 0.0005) atual = alvo;
        pintarEntrada(atual);
        if (atual !== alvo) agendar();
      }
    }

    // -- salas --
    for (var i = 0; i < salas.length; i++) {
      var s = salas[i];
      var topoRel = s.topo - y;               // topo da sala em relação à janela
      var fim = topoRel + s.altura;           // fim da sala em relação à janela
      var perto = topoRel < vh * 2.5 && fim > -vh * 0.5;
      if (perto !== s.perto) {
        s.perto = perto;
        s.el.classList.toggle('is-perto', perto);
        if (perto) pedirImagem(s);
      }
      if (topoRel >= vh || fim <= 0) continue; // fora da tela: nada a animar

      // zoom leve: a sala "chega" e assenta
      var chegada = limitar((vh - topoRel) / vh, 0, 1);
      var dentro = limitar(-topoRel / Math.max(1, s.altura - vh), 0, 1);
      var zoom = 'scale(' + (1.1 - 0.07 * chegada - 0.03 * dentro).toFixed(4) + ')';
      if (zoom !== s.zoom) { s.zoom = zoom; s.img.style.transform = zoom; }

      // a luz acende enquanto a sala sobe; com ela no lugar, a foto fica limpa
      var penumbra = ((1 - suave(faixa(chegada, 0.2, 0.92))) * 0.42).toFixed(3);
      if (penumbra !== s.penumbra) { s.penumbra = penumbra; s.luz.style.opacity = penumbra; }

      // brilho só na passagem: começa quando a próxima sala está para entrar
      // e cresce enquanto ela sobe; durante a sala o fundo fica nítido.
      var falta = fim - vh;                   // > 0: ainda há conteúdo desta sala abaixo da janela
      var brilho = (suave(faixa(-falta, -vh * 0.16, vh * 0.5)) * 0.8).toFixed(3);
      if (brilho !== s.brilho) { s.brilho = brilho; s.veu.style.opacity = brilho; }
    }
  };

  var agendar = function () {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(quadro);
  };

  var remedir = function () {
    sujo = true;
    agendar();
  };

  var aoRedimensionar = function () {
    if (comFx) ajustarFoco();
    remedir();
  };

  // Sala atual no mapa lateral
  if (comFx && mapa && 'IntersectionObserver' in window) {
    var noMeio = [];
    var obsMapa = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        var i = noMeio.indexOf(e.target);
        if (e.isIntersecting && i < 0) noMeio.push(e.target);
        if (!e.isIntersecting && i >= 0) noMeio.splice(i, 1);
      });
      var atualId = noMeio.length ? noMeio[noMeio.length - 1].id : '';
      mapa.classList.toggle('is-ligado', !!atualId);
      linksMapa.forEach(function (a) {
        if (a.getAttribute('href') === '#' + atualId) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-48% 0px -48% 0px' });
    salas.forEach(function (s) { obsMapa.observe(s.el); });
    todos('[data-mapa]').forEach(function (el) { obsMapa.observe(el); });
  }

  /* ---------- Fotos vivas nos cartões ----------
     Mouse: toca ao passar por cima (ou ao focar o link pelo teclado). Os cartões largos,
     que ficam sozinhos na tela, tocam também na rolagem.
     Toque: toca o cartão que está no meio da tela.
     Economia de dados, conexão 2G ou movimento reduzido: fica só a foto. */
  var rede = navigator.connection;
  var poupar = !!rede && (rede.saveData || /2g$/.test(rede.effectiveType || ''));
  var molduras = todos('.cartao__img[data-clipe]');
  if (comFx && !poupar && molduras.length && 'IntersectionObserver' in window) {
    var temMouse = window.matchMedia('(hover: hover) and (pointer: fine)');
    var vivas = molduras.map(function (el) {
      return { el: el, cartao: el.closest('.cartao'), video: null, mouse: false, foco: false, rolagem: false, ligada: false, espera: 0 };
    });

    var criarVideo = function (f) {
      if (!f.el.getAttribute('data-clipe')) return; // a gerente trocou a foto: fica só a foto nova
      var v = document.createElement('video');
      v.className = 'cartao__clipe';
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.tabIndex = -1;
      v.disablePictureInPicture = true;
      v.addEventListener('playing', function () { if (f.ligada) v.classList.add('is-tocando'); });
      v.src = f.el.getAttribute('data-clipe');
      f.video = v;
      f.el.appendChild(v);
    };

    var atualizarViva = function (f) {
      var ligar = f.mouse || f.foco || f.rolagem;
      if (ligar === f.ligada) return;
      f.ligada = ligar;
      clearTimeout(f.espera);
      if (ligar) {
        // pequena espera: quem só passa depressa não baixa nada
        f.espera = setTimeout(function () {
          if (!f.video) criarVideo(f);
          if (!f.video) return;
          var p = f.video.play();
          if (p && p.catch) p.catch(function () { /* reprodução bloqueada: fica a foto */ });
        }, f.rolagem ? 220 : 90);
      } else if (f.video) {
        f.video.classList.remove('is-tocando');
        // termina o fade antes de parar e volta ao quadro igual à foto
        f.espera = setTimeout(function () { f.video.pause(); f.video.currentTime = 0; }, 520);
      }
    };

    vivas.forEach(function (f) {
      f.cartao.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') { f.mouse = true; atualizarViva(f); } });
      f.cartao.addEventListener('pointerleave', function () { f.mouse = false; atualizarViva(f); });
      f.cartao.addEventListener('focusin', function (ev) { f.foco = ev.target.matches(':focus-visible'); atualizarViva(f); });
      f.cartao.addEventListener('focusout', function () { f.foco = false; atualizarViva(f); });
    });

    var obsVivas = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        var f = vivas[molduras.indexOf(e.target)];
        f.rolagem = e.isIntersecting && (!temMouse.matches || f.cartao.classList.contains('cartao--largo'));
        atualizarViva(f);
      });
    }, { rootMargin: '-46% 0px -46% 0px' });
    molduras.forEach(function (el) { obsVivas.observe(el); });
  }

  // Botão flutuante de agendar (celular): aparece depois da entrada e some no Contato,
  // onde já há botões de agendar.
  var flutuante = document.querySelector('.agendar-flutuante');
  var salasInicio = document.getElementById('salas');
  var contato = document.getElementById('contato');
  if (flutuante && salasInicio && 'IntersectionObserver' in window) {
    // observa cada seção (e não uma borda): pular direto para uma sala pelo menu também conta
    var naTela = [], noContato = false;
    var mostrar = function () { flutuante.classList.toggle('is-visivel', naTela.length > 0 && !noContato); };
    var obsFlut = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var i = naTela.indexOf(e.target);
        if (e.isIntersecting && i < 0) naTela.push(e.target);
        if (!e.isIntersecting && i >= 0) naTela.splice(i, 1);
      });
      mostrar();
    }, { rootMargin: '0px 0px -35% 0px' });
    [salasInicio].concat(salas.map(function (s) { return s.el; }), todos('[data-mapa]')).forEach(function (el) { obsFlut.observe(el); });
    if (contato) new IntersectionObserver(function (es) { noContato = es[0].isIntersecting; mostrar(); }).observe(contato);
  } else if (flutuante) {
    flutuante.classList.add('is-visivel');
  }

  /* ---------- Valores e procedimentos ----------
     O HTML já chega com os valores de assets/data/agenda.json. Depois da carga, a página
     confere o que a gerente mudou (/gerente): nome, preço, foto, procedimentos criados
     por ela ou tirados do site. As mesmas regras de texto do gerador da página. */
  var moedaStudio = function (v) {
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  var valorStudio = function (s) {
    if (s.semPreco) return s.modo === 'avaliacao' ? 'na avaliação' : 'sob consulta';
    return (s.aPartir ? 'a partir de ' : '') + moedaStudio(s.preco);
  };
  var rotuloStudio = function (s, titulo) {
    var t = titulo.toLowerCase();
    var sub = s.sub || '';
    var r = s.nome.toLowerCase() === t ? (sub || 'Valor') : s.nome + (sub && t.indexOf(sub.toLowerCase()) < 0 ? ' · ' + sub : '');
    return r.charAt(0).toUpperCase() + r.slice(1);
  };
  var criar = function (tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto) n.textContent = texto;
    return n;
  };
  var linhaPreco = function (s, titulo) {
    var li = criar('li');
    li.appendChild(criar('span', '', rotuloStudio(s, titulo)));
    li.appendChild(criar('b', '', valorStudio(s)));
    return li;
  };
  var trocarFoto = function (moldura, src) {
    var img = moldura && moldura.querySelector('img');
    if (!img || img.getAttribute('src') === src) return;
    img.src = src;
    moldura.removeAttribute('data-clipe');
    var v = moldura.querySelector('video');
    if (v) v.parentNode.removeChild(v);
  };

  var aplicarAjustes = function (base, lista) {
    var porId = {}, fotoBase = {}, naPagina = {};
    lista.forEach(function (s) { porId[s.id] = s; });
    base.servicos.forEach(function (s) { fotoBase[s.id] = s.img; });
    var visivel = function (s) { return s && s.modo !== 'oculto'; };
    var paginaAgenda = (document.querySelector('a[data-agendar]') || { getAttribute: function () { return 'agendamento.html'; } }).getAttribute('href').split('?')[0];
    var zap = 'https://api.whatsapp.com/send?phone=' + base.estudio.whatsapp + '&text=';

    // cartões dos procedimentos: valores, foto e cartões que ficaram vazios
    todos('.cartao[data-servicos]').forEach(function (cartao) {
      var ids = cartao.getAttribute('data-servicos').split(',');
      var titulo = cartao.querySelector('h3').textContent;
      var ul = cartao.querySelector('.precos');
      var vis = ids.map(function (id) { naPagina[id] = true; return porId[id]; }).filter(visivel);
      cartao.hidden = !vis.length;
      if (ul) {
        ul.textContent = '';
        vis.forEach(function (s) { ul.appendChild(linhaPreco(s, titulo)); });
      }
      var p = porId[ids[0]];
      if (p && p.img !== fotoBase[p.id]) trocarFoto(cartao.querySelector('.cartao__img'), p.img);
    });

    // pacotes de noiva e cursos: a lista inteira vem da agenda
    todos('[data-lista]').forEach(function (ul) {
      var cat = ul.getAttribute('data-lista');
      var curso = cat === 'cursos';
      var itens = {};
      todos('.pacote[data-servico]', ul).forEach(function (li) { itens[li.getAttribute('data-servico')] = li; });
      lista.filter(function (s) { return s.cat === cat; }).forEach(function (s) {
        naPagina[s.id] = true;
        var li = itens[s.id];
        if (!visivel(s)) { if (li) li.hidden = true; return; }
        if (!li) {
          li = criar('li', 'pacote');
          li.setAttribute('data-servico', s.id);
          li.appendChild(criar('p', 'sobre'));
          li.appendChild(criar('h3', 'titulo'));
          if (!curso) li.appendChild(criar('p', 'pacote__preco'));
          li.appendChild(criar('p'));
          var a = criar('a', 'link-seta', curso ? 'Quero saber do curso' : 'Falar sobre este pacote');
          a.href = zap + encodeURIComponent('Olá! Vim pelo site e quero saber sobre ' + (curso ? 'o curso de ' : 'o pacote ') + s.nome + '.');
          a.target = '_blank';
          a.rel = 'noopener';
          li.appendChild(a);
          ul.appendChild(li);
        }
        li.hidden = false;
        var sobre = li.querySelector('.sobre');
        if (!sobre) { sobre = criar('p', 'sobre'); li.insertBefore(sobre, li.firstChild); }
        sobre.textContent = s.sub || '';
        sobre.hidden = !s.sub;
        li.querySelector('h3').textContent = s.nome;
        var preco = li.querySelector('.pacote__preco');
        if (preco) preco.textContent = valorStudio(s);
        li.querySelector('p:not([class])').textContent = s.desc || '';
      });
    });

    // procedimentos sem cartão (criados na gerência ou de volta ao site): entram na sala da categoria
    todos('.cartao--gerado').forEach(function (c) { c.parentNode.removeChild(c); });
    todos('.precos [data-gerado]').forEach(function (li) { li.parentNode.removeChild(li); });
    lista.forEach(function (s) {
      if (naPagina[s.id] || !visivel(s)) return;
      var grade = todos('.cartoes[data-cats]').filter(function (g) { return g.getAttribute('data-cats').split(',').indexOf(s.cat) >= 0; })[0];
      if (!grade) return;
      var largo = grade.querySelector('.cartao--largo .precos');
      if (largo) {
        // sala de um cartão só (Unhas, Bem-estar): o procedimento entra na lista de valores
        var li = linhaPreco(s, grade.querySelector('.cartao--largo h3').textContent);
        li.setAttribute('data-gerado', '');
        largo.appendChild(li);
        largo.closest('.cartao').hidden = false;
        return;
      }
      var cartao = criar('article', 'cartao cartao--gerado');
      cartao.setAttribute('data-servicos', s.id);
      var moldura = criar('div', 'cartao__img');
      var img = new Image();
      img.src = s.img;
      img.alt = '';
      img.width = 720;
      img.height = 900;
      img.loading = 'lazy';
      img.decoding = 'async';
      moldura.appendChild(img);
      cartao.appendChild(moldura);
      var txt = criar('div', 'cartao__txt');
      txt.appendChild(criar('h3', 'titulo', s.nome));
      if (s.desc) txt.appendChild(criar('p', '', s.desc));
      var ul = criar('ul', 'precos');
      ul.appendChild(linhaPreco(s, s.nome));
      txt.appendChild(ul);
      var a = criar('a', 'link-seta', s.modo === 'avaliacao' ? 'Agendar avaliação' : s.modo === 'whatsapp' ? 'Falar no WhatsApp' : 'Agendar horário');
      a.href = paginaAgenda + '?servico=' + encodeURIComponent(s.id);
      a.target = '_blank';
      a.rel = 'noopener';
      txt.appendChild(a);
      cartao.appendChild(txt);
      grade.appendChild(cartao);
    });
    remedir();
  };

  var carregarAjustes = function () {
    if (!window.fetch || !window.Promise || location.protocol === 'file:') return;
    var base;
    fetch('assets/data/agenda.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('agenda'); return r.json(); })
      .then(function (j) {
        base = j;
        if (window.CondessaCatalogo) return;
        return new Promise(function (ok, erro) {
          var sc = document.createElement('script');
          sc.src = 'assets/js/catalogo.js?v=25';
          sc.onload = ok;
          sc.onerror = erro;
          document.head.appendChild(sc);
        });
      })
      .then(function () { return window.CondessaCatalogo.carregar(); })
      .then(function (r) { aplicarAjustes(base, window.CondessaCatalogo.studio(base, r.catalogo.agenda)); })
      .catch(function () { /* fica o que veio no HTML */ });
  };
  // depois da carga da página, sem disputar a rede com as fotos
  var quandoLivre = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 400); })(carregarAjustes); };
  if (document.readyState === 'complete') quandoLivre();
  else window.addEventListener('load', quandoLivre);

  window.addEventListener('scroll', agendar, { passive: true });
  window.addEventListener('resize', aoRedimensionar);
  window.addEventListener('load', aoRedimensionar);
  retrato.addEventListener('change', aoRedimensionar);
  if (camImg && !camImg.complete) camImg.addEventListener('load', aoRedimensionar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remedir);
  // Qualquer mudança de altura do conteúdo (fontes, imagens, quebra de linha) invalida o cache.
  if ('ResizeObserver' in window) {
    var principal = document.querySelector('main');
    if (principal) new ResizeObserver(remedir).observe(principal);
  }

  if (comFx) ajustarFoco();
  agendar();
})();
