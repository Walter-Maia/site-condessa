/* Shop: abas por ponto, tópicos, busca e detalhe do produto. A sacola e o pedido
   ficam no chat (chat.js): o + de cada produto registra o item na conversa e a
   compra inteira acontece por lá, terminando no WhatsApp da loja.

   O catálogo (pontos, tópicos e produtos) vem de catalogo.js e é editado pela
   gerente em gerente.html. Em cada produto:
   - pergunta: o que o chat pergunta antes de fechar (cor, tom, referência...);
   - fala: o comentário do chat quando o produto entra no pedido. */
(function () {
  'use strict';

  /* =====================================================================
     CONFIGURAÇÃO
     PRECOS_ILUSTRATIVOS: enquanto o catálogo tiver valores de exemplo, o site
     avisa que o preço é confirmado no atendimento. Mude para false quando os
     preços reais estiverem cadastrados.
     ===================================================================== */
  var PRECOS_ILUSTRATIVOS = true;
  var WHATSAPP = '5531975125527';

  var Cat = window.CondessaCatalogo;
  var raiz = document.documentElement;
  var comFx = raiz.classList.contains('fx');
  var $ = function (id) { return document.getElementById(id); };
  var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  var semAcento = function (s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  };

  var criar = function (tag, classe, texto) {
    var el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  };

  $('aviso-preco').hidden = !PRECOS_ILUSTRATIVOS;

  /* ---------- Revelar ao rolar ---------- */
  var itens = Array.prototype.slice.call(document.querySelectorAll('[data-revelar]'));
  if (comFx && 'IntersectionObserver' in window) {
    var alturaJanela = window.innerHeight;
    itens.forEach(function (el) {
      if (el.getBoundingClientRect().top < alturaJanela * 0.92) el.classList.add('is-visivel');
    });
    raiz.classList.add('revelar-armado');
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-visivel'); obs.unobserve(e.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    itens.forEach(function (el) { if (!el.classList.contains('is-visivel')) obs.observe(el); });
  }


  var iniciar = function (catalogo) {
    /* ---------- Catálogo ---------- */
    var pontoPor = {};
    catalogo.pontos.forEach(function (p) {
      pontoPor[p.id] = p;
      p.topicoPor = {};
      p.topicos.forEach(function (t) { p.topicoPor[t.id] = t; });
    });
    // só o que está visível e tem ponto; a ordem do cadastro é a de "Destaques"
    var PRODUTOS = catalogo.produtos.filter(function (p) { return p.ativo !== false && pontoPor[p.ponto]; });
    var porId = {};
    PRODUTOS.forEach(function (p, i) { p.ordem = i; porId[p.id] = p; });
    var nomePonto = function (p) { return pontoPor[p.ponto].nome; };
    var nomeTopico = function (p) { var t = pontoPor[p.ponto].topicoPor[p.topico]; return t ? t.nome : ''; };
    var temProduto = function (ponto, topico) {
      return PRODUTOS.some(function (p) { return p.ponto === ponto && (!topico || p.topico === topico); });
    };
    var PONTOS = catalogo.pontos.filter(function (p) { return temProduto(p.id); });

    /* ---------- Estado (a aba aberta também vai para o endereço: ?secao=olhos) ---------- */
    var estado = { ponto: 'todos', topico: '', busca: '', ordem: 'destaque' };
    try {
      var q = new URLSearchParams(location.search);
      var inicial = pontoPor[q.get('secao')];
      if (inicial && temProduto(inicial.id)) {
        estado.ponto = inicial.id;
        if (inicial.topicoPor[q.get('topico')] && temProduto(inicial.id, q.get('topico'))) estado.topico = q.get('topico');
      }
    } catch (e) { /* endereço sem parâmetros */ }

    var guardarEndereco = function () {
      try {
        var u = new URL(location.href);
        u.searchParams.delete('secao');
        u.searchParams.delete('topico');
        if (estado.ponto !== 'todos') u.searchParams.set('secao', estado.ponto);
        if (estado.topico) u.searchParams.set('topico', estado.topico);
        history.replaceState(history.state, '', u);
      } catch (e) { /* file:// em alguns navegadores */ }
    };

    /* ---------- Chat de pedidos (sacola + compra pelo WhatsApp) ---------- */
    var chat = window.CondessaChat ? window.CondessaChat({
      produtos: PRODUTOS,
      foto: Cat.foto,
      whatsapp: WHATSAPP,
      precosIlustrativos: PRECOS_ILUSTRATIVOS,
      botaoSacola: $('abrir-sacola'),
      contador: $('contador'),
      aoVerProdutos: function () {
        var alvo = $('produtos');
        if (alvo) alvo.scrollIntoView({ behavior: comFx ? 'smooth' : 'auto', block: 'start' });
      }
    }) : null;

    var abrirChat = $('abrir-chat');
    if (abrirChat) {
      abrirChat.addEventListener('click', function () {
        if (chat) chat.abrir();
        else window.open('https://wa.me/' + WHATSAPP, '_blank', 'noopener');
      });
    }

    // Sem o chat (script bloqueado), o + ainda leva ao WhatsApp com o produto.
    var adicionar = function (id, origem) {
      if (chat) { chat.adicionar(id, origem); return; }
      var p = porId[id];
      if (!p) return;
      window.open('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent('Olá! Vim pelo site e quero: ' + p.nome), '_blank', 'noopener');
    };

    /* ---------- Abas (pontos) ---------- */
    var abas = $('abas');
    var chips = $('chips');
    var faixa = $('filtros');
    var grade = $('grade');
    var resumo = $('resumo');
    var vazio = $('vazio');

    [{ id: 'todos', nome: 'Todos' }].concat(PONTOS).forEach(function (p) {
      var b = criar('button', 'aba', p.nome);
      b.type = 'button';
      b.id = 'aba-' + p.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('data-ponto', p.id);
      b.setAttribute('aria-controls', 'grade');
      abas.appendChild(b);
    });

    var marcarAba = function () {
      Array.prototype.forEach.call(abas.children, function (b) {
        var ativa = b.getAttribute('data-ponto') === estado.ponto;
        b.setAttribute('aria-selected', ativa ? 'true' : 'false');
        b.tabIndex = ativa ? 0 : -1;
        if (ativa) {
          grade.setAttribute('aria-labelledby', b.id);
          // traz a aba para dentro da faixa quando ela rola de lado (sem mexer na página)
          var sobra = b.offsetLeft - abas.clientWidth / 2 + b.offsetWidth / 2;
          if (abas.scrollWidth > abas.clientWidth) abas.scrollTo({ left: sobra, behavior: comFx ? 'smooth' : 'auto' });
        }
      });
    };

    // Tópicos do ponto aberto. Com um tópico só, a linha não aparece.
    var desenharChips = function () {
      chips.textContent = '';
      var ponto = pontoPor[estado.ponto];
      var topicos = ponto ? ponto.topicos.filter(function (t) { return temProduto(ponto.id, t.id); }) : [];
      chips.hidden = topicos.length < 2;
      if (chips.hidden) return;
      [{ id: '', nome: 'Tudo de ' + ponto.nome }].concat(topicos).forEach(function (t) {
        var b = criar('button', 'chip', t.nome);
        b.type = 'button';
        b.setAttribute('data-topico', t.id);
        b.setAttribute('aria-pressed', t.id === estado.topico ? 'true' : 'false');
        chips.appendChild(b);
      });
      chips.scrollLeft = 0;
    };

    // Se a pessoa já rolou o catálogo, volta ao começo da lista ao trocar de aba.
    var voltarAoComeco = function () {
      var topo = parseFloat(getComputedStyle(raiz).getPropertyValue('--topo')) || 70;
      var y = grade.getBoundingClientRect().top + window.scrollY - topo - faixa.offsetHeight - 44;
      if (window.scrollY > y) window.scrollTo({ top: y, behavior: comFx ? 'smooth' : 'auto' });
    };

    var abrirPonto = function (id, topico) {
      estado.ponto = id;
      estado.topico = topico || '';
      marcarAba();
      desenharChips();
      desenharGrade();
      guardarEndereco();
      voltarAoComeco();
    };

    abas.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ponto]');
      if (!b) return;
      if (estado.busca) { estado.busca = ''; $('busca').value = ''; }
      abrirPonto(b.getAttribute('data-ponto'));
    });

    // setas, Home e End andam entre as abas
    abas.addEventListener('keydown', function (ev) {
      var lista = Array.prototype.slice.call(abas.children);
      var i = lista.indexOf(document.activeElement);
      if (i < 0) return;
      var alvo = ev.key === 'ArrowRight' ? lista[(i + 1) % lista.length] :
        ev.key === 'ArrowLeft' ? lista[(i - 1 + lista.length) % lista.length] :
        ev.key === 'Home' ? lista[0] : ev.key === 'End' ? lista[lista.length - 1] : null;
      if (!alvo) return;
      ev.preventDefault();
      alvo.focus();
      alvo.click();
    });

    chips.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-topico]');
      if (!b) return;
      estado.topico = b.getAttribute('data-topico');
      Array.prototype.forEach.call(chips.children, function (c) {
        c.setAttribute('aria-pressed', c === b ? 'true' : 'false');
      });
      desenharGrade();
      guardarEndereco();
      voltarAoComeco();
    });

    /* ---------- Grade ---------- */
    var filtrar = function () {
      var termo = semAcento(estado.busca.trim());
      var lista = PRODUTOS.filter(function (p) {
        if (estado.ponto !== 'todos' && p.ponto !== estado.ponto) return false;
        if (estado.topico && p.topico !== estado.topico) return false;
        if (!termo) return true;
        return semAcento(p.nome + ' ' + p.marca + ' ' + nomePonto(p) + ' ' + nomeTopico(p) + ' ' + p.desc).indexOf(termo) >= 0;
      });
      lista.sort(function (a, b) {
        if (estado.ordem === 'menor') return a.preco - b.preco;
        if (estado.ordem === 'maior') return b.preco - a.preco;
        if (estado.ordem === 'az') return a.nome.localeCompare(b.nome, 'pt-BR');
        return a.ordem - b.ordem;
      });
      return lista;
    };

    var ICONE_MAIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

    var cartao = function (p, n) {
      var art = criar('article', 'produto');
      art.style.setProperty('--n', Math.min(n, 12));

      var ver = criar('button', 'produto__ver');
      ver.type = 'button';
      ver.setAttribute('data-ver', p.id);
      ver.setAttribute('aria-label', 'Ver detalhes de ' + p.nome);
      var img = new Image();
      img.alt = '';
      img.width = 800;
      img.height = 800;
      img.loading = 'lazy';
      img.decoding = 'async';
      if (Cat.temMiniatura(p)) {
        img.sizes = '(min-width: 1320px) 300px, (min-width: 1040px) 23vw, (min-width: 700px) 31vw, 47vw';
        img.srcset = Cat.foto(p, true) + ' 480w, ' + Cat.foto(p) + ' 800w';
      }
      img.src = Cat.foto(p);
      ver.appendChild(img);
      var esgotado = p.estoque === 0;
      if (esgotado) art.classList.add('is-esgotado');
      if (esgotado || p.selo) ver.appendChild(criar('span', 'produto__selo', esgotado ? 'Esgotado' : p.selo));

      var txt = criar('div', 'produto__txt');
      txt.appendChild(criar('p', 'produto__cat', p.marca || nomeTopico(p) || nomePonto(p)));
      txt.appendChild(criar('h3', 'produto__nome', p.nome));
      var linha = criar('div', 'produto__linha');
      linha.appendChild(criar('span', 'produto__preco', moeda.format(p.preco)));
      var add = criar('button', 'produto__add');
      add.type = 'button';
      add.setAttribute('data-add', p.id);
      add.setAttribute('aria-label', esgotado ? p.nome + ' está esgotado' : 'Adicionar ' + p.nome + ' ao pedido no chat');
      add.disabled = esgotado;
      add.innerHTML = ICONE_MAIS;
      linha.appendChild(add);
      txt.appendChild(linha);
      if (!esgotado && typeof p.estoque === 'number' && p.estoque <= 3) {
        txt.appendChild(criar('p', 'produto__ultimas', p.estoque === 1 ? 'Última unidade' : 'Últimas ' + p.estoque + ' unidades'));
      }

      art.appendChild(ver);
      art.appendChild(txt);
      return art;
    };

    var prateleira = function (lista, n) {
      var div = criar('div', 'grade');
      lista.forEach(function (p, i) { div.appendChild(cartao(p, n + i)); });
      return div;
    };

    var desenharGrade = function () {
      var lista = filtrar();
      var ponto = pontoPor[estado.ponto];
      var frag = document.createDocumentFragment();
      // dentro de um ponto, sem tópico escolhido: uma prateleira por tópico
      if (ponto && !estado.topico && !estado.busca.trim()) {
        var n = 0;
        ponto.topicos.concat([{ id: null, nome: 'Outros' }]).forEach(function (t) {
          var itens = lista.filter(function (p) { return t.id === null ? !ponto.topicoPor[p.topico] : p.topico === t.id; });
          if (!itens.length) return;
          var grupo = criar('section', 'grupo');
          var h = criar('h3', 'grupo__titulo', t.nome);
          h.appendChild(criar('small', '', itens.length + (itens.length === 1 ? ' produto' : ' produtos')));
          grupo.appendChild(h);
          grupo.appendChild(prateleira(itens, n));
          n += itens.length;
          frag.appendChild(grupo);
        });
      } else {
        frag.appendChild(prateleira(lista, 0));
      }
      grade.textContent = '';
      grade.appendChild(frag);
      vazio.hidden = lista.length > 0;
      var onde = ponto ? ' em ' + ponto.nome + (estado.topico && ponto.topicoPor[estado.topico] ? ' · ' + ponto.topicoPor[estado.topico].nome : '') : '';
      resumo.textContent = lista.length === 0 ? '' : lista.length + (lista.length === 1 ? ' produto' : ' produtos') + onde;
    };

    grade.addEventListener('click', function (ev) {
      var add = ev.target.closest('[data-add]');
      if (add) {
        var foto = add.closest('.produto').querySelector('.produto__ver img');
        adicionar(add.getAttribute('data-add'), foto);
        return;
      }
      var ver = ev.target.closest('[data-ver]');
      if (ver) abrirDetalhe(ver.getAttribute('data-ver'));
    });

    // A busca vale para a loja inteira: ao digitar, volta para a aba Todos.
    var espera;
    $('busca').addEventListener('input', function (ev) {
      estado.busca = ev.target.value;
      clearTimeout(espera);
      espera = setTimeout(function () {
        if (estado.busca.trim() && estado.ponto !== 'todos') {
          estado.ponto = 'todos';
          estado.topico = '';
          marcarAba();
          desenharChips();
          guardarEndereco();
        }
        desenharGrade();
      }, 140);
    });

    $('ordem').addEventListener('change', function (ev) {
      estado.ordem = ev.target.value;
      desenharGrade();
    });

    $('limpar').addEventListener('click', function () {
      estado.busca = '';
      $('busca').value = '';
      abrirPonto('todos');
    });

    /* ---------- Detalhe ---------- */
    var detalhe = $('detalhe');
    var idDetalhe = null;

    var abrirDetalhe = function (id) {
      var p = porId[id];
      if (!p) return;
      idDetalhe = id;
      $('detalhe-img').src = Cat.foto(p);
      $('detalhe-img').alt = p.img ? p.nome + ' (imagem ilustrativa)' : '';
      $('detalhe-cat').textContent = (p.marca ? p.marca + ' · ' : '') + nomePonto(p) + (nomeTopico(p) ? ' · ' + nomeTopico(p) : '');
      $('detalhe-nome').textContent = p.nome;
      $('detalhe-desc').textContent = p.desc;
      $('detalhe-preco').textContent = moeda.format(p.preco);
      $('detalhe-add').disabled = p.estoque === 0;
      $('detalhe-add').textContent = p.estoque === 0 ? 'Esgotado no momento' : 'Adicionar ao pedido';
      var pontos = $('detalhe-pontos');
      pontos.textContent = '';
      (p.pontos || []).forEach(function (t) { pontos.appendChild(criar('li', '', t)); });
      if (typeof detalhe.showModal === 'function') detalhe.showModal();
      else detalhe.setAttribute('open', '');
    };

    var fecharDetalhe = function () {
      if (typeof detalhe.close === 'function') detalhe.close();
      else detalhe.removeAttribute('open');
    };

    $('fechar-detalhe').addEventListener('click', fecharDetalhe);
    detalhe.addEventListener('click', function (ev) {
      if (ev.target === detalhe) fecharDetalhe(); // clique no fundo
    });
    $('detalhe-add').addEventListener('click', function () {
      if (!idDetalhe) return;
      adicionar(idDetalhe, $('detalhe-img'));
      fecharDetalhe();
    });


    /* ---------- Início ---------- */
    marcarAba();
    desenharChips();
    desenharGrade();
  };

  if (Cat) Cat.carregar().then(function (r) { iniciar(r.catalogo); });
})();
