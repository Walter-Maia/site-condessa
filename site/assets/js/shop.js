/* Shop: catálogo, filtros e detalhe do produto. A sacola e o pedido ficam no
   chat (chat.js): o + de cada produto registra o item na conversa e a compra
   inteira acontece por lá, terminando no WhatsApp da loja.
   Fonte única do catálogo: a lista PRODUTOS abaixo.
   - pergunta: o que o chat pergunta antes de fechar (cor, tom, referência...);
   - fala: o comentário do chat quando o produto entra no pedido. */
(function () {
  'use strict';

  /* =====================================================================
     CONFIGURAÇÃO
     PRECOS_ILUSTRATIVOS: os valores abaixo são de exemplo. Troque pelos
     preços reais e mude para false para sumir com os avisos do site.
     ===================================================================== */
  var PRECOS_ILUSTRATIVOS = true;
  var WHATSAPP = '5531975125527';

  var CATEGORIAS = [
    { id: 'todos', nome: 'Todos' },
    { id: 'rosto', nome: 'Rosto' },
    { id: 'olhos', nome: 'Olhos' },
    { id: 'labios', nome: 'Lábios' },
    { id: 'perfumes', nome: 'Perfumes' },
    { id: 'acessorios', nome: 'Acessórios' },
    { id: 'kits', nome: 'Kits' }
  ];

  var PRODUTOS = [
    {
      id: 'paleta-contorno', cat: 'rosto', selo: 'Queridinho', preco: 119.9, img: 'prod-paleta.webp',
      nome: 'Paleta de contorno Fran', marca: 'Fran by Franciny Ehlke',
      desc: 'Se fosse para escolher um único item de maquiagem para a vida toda, a Tamires ficaria com esta paleta.',
      pontos: ['Tons para iluminar e contornar', 'Textura cremosa, fácil de esfumar'],
      fala: 'A paleta preferida da Tamires! ✨'
    },
    {
      id: 'perfume-arabe', cat: 'perfumes', selo: 'Importado', preco: 189.9, img: 'prod-perfume-arabe.webp',
      nome: 'Perfume árabe', marca: 'Perfumes árabes',
      desc: 'Fragrâncias marcantes, daquelas que não passam despercebidas. Informe a referência desejada ao finalizar.',
      pontos: ['Para começar: A017, A002 e A024', 'Masculinos: A032, 005 e 443', 'Peça ajuda para escolher pelo WhatsApp'],
      fala: 'Perfume árabe anotado! Na hora de fechar eu pergunto a referência.',
      pergunta: {
        rotulo: 'Referência',
        txt: 'Qual referência do *perfume árabe* você quer? Para começar, as queridinhas são A017, A002 e A024.',
        opcoes: ['A017', 'A002', 'A024', 'A032', '005', '443', 'Quero ajuda']
      }
    },
    {
      id: 'bronzer-ruby', cat: 'rosto', preco: 49.9, img: 'prod-bronzer.webp',
      nome: 'Bronzer Ruby Kisses', marca: 'Ruby Kisses',
      desc: 'Efeito bronzeado elegante, que realça os contornos e dá acabamento à pele.',
      pontos: ['Cor usada nos nossos vídeos: Banho de Sol']
    },
    {
      id: 'lip-oil-ruby', cat: 'labios', selo: '4 cores', preco: 29.9, img: 'prod-lip-oil.webp',
      nome: 'Lip Oil Ruby Kisses', marca: 'Ruby Kisses',
      desc: 'Lábios macios, hidratados e com brilho para o dia a dia.',
      pontos: ['Quatro cores disponíveis', 'Diga a cor escolhida ao finalizar o pedido'],
      pergunta: {
        rotulo: 'Cor',
        txt: 'O *Lip Oil* tem quatro cores. Qual você quer? Pode escrever aqui ou decidir no atendimento.',
        opcoes: ['Escolho no atendimento']
      }
    },
    {
      id: 'mascara-panda', cat: 'olhos', preco: 44.9, img: 'prod-mascara.webp',
      nome: 'Máscara de cílios Panda', marca: 'Dailus',
      desc: 'Volume nos cílios sem bagunça na hora de tirar: forma uma película nos fios e sai com água morna.',
      pontos: ['Sem o famoso efeito panda', 'Remoção prática com água morna'],
      fala: 'Volume sem o efeito panda. Boa escolha!'
    },
    {
      id: 'blush-liquido', cat: 'rosto', preco: 34.9, img: 'prod-blush.webp',
      nome: 'Blush líquido Glossy rosa coral', marca: '',
      desc: 'Tom rosa coral com brilho dourado e pigmentação na medida.',
      pontos: ['Fórmula vegana com vitamina E', 'Multifuncional: rosto, lábios e olhos', 'Aplicador cushion com trava contra vazamentos']
    },
    {
      id: 'corretivo-latika', cat: 'rosto', preco: 39.9, img: 'prod-corretivo.webp',
      nome: 'Corretivo líquido Latika', marca: 'Latika',
      desc: 'O item que a Kelly, da nossa equipe, levaria para a vida toda.',
      pontos: ['Consulte os tons disponíveis'],
      fala: 'O corretivo que a Kelly, da nossa equipe, levaria para a vida toda!',
      pergunta: {
        rotulo: 'Tom',
        txt: 'E o tom do *corretivo Latika*?',
        opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda']
      }
    },
    {
      id: 'base-liquida', cat: 'rosto', preco: 69.9, img: 'prod-base.webp',
      nome: 'Base líquida', marca: 'Mascavo e outras marcas',
      desc: 'Bases de marcas brasileiras em vários tons de pele. Na loja, a equipe ajuda a acertar a cor.',
      pontos: ['Informe o seu tom ao finalizar'],
      pergunta: {
        rotulo: 'Tom',
        txt: 'Qual o seu tom de *base*? Se tiver dúvida, a equipe ajuda a acertar a cor.',
        opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda']
      }
    },
    {
      id: 'fixador-real-fix', cat: 'rosto', preco: 54.9, img: 'prod-fixador.webp',
      nome: 'Fixador de maquiagem Real Fix', marca: 'Vizzela',
      desc: 'Para quem diz que a maquiagem não dura: a solução vai no final da make.',
      pontos: ['Bruma fixadora em spray']
    },
    {
      id: 'balance-cream', cat: 'rosto', preco: 59.9, img: 'prod-balance.webp',
      nome: 'Balance Cream', marca: 'Make More',
      desc: 'Preparador de pele que virou queridinho do momento por aqui.',
      pontos: ['Repõe a hidratação', 'Minimiza os poros', 'Dermatologicamente testado']
    },
    {
      id: 'brand-collection', cat: 'perfumes', preco: 79.9, img: 'prod-brand.webp',
      nome: 'Perfume Brand Collection', marca: 'Brand Collection',
      desc: 'Fragrâncias inspiradas em clássicos da perfumaria, para estar sempre cheirosa.',
      pontos: ['Informe a numeração desejada ao finalizar'],
      pergunta: {
        rotulo: 'Numeração',
        txt: 'Qual numeração do *Brand Collection* você quer? Se não souber, a equipe indica pelo perfume de que você gosta.',
        opcoes: ['Quero indicação']
      }
    },
    {
      id: 'batom-vermelho', cat: 'labios', preco: 32.9, img: 'prod-batom.webp',
      nome: 'Batom vermelho', marca: '',
      desc: 'Um batom vermelho tem um impacto belíssimo. Clássico para olho neutro e boca marcada.',
      pontos: ['Consulte as marcas e acabamentos disponíveis'],
      pergunta: {
        rotulo: 'Acabamento',
        txt: 'Para o *batom vermelho*: prefere acabamento matte ou cremoso?',
        opcoes: ['Matte', 'Cremoso', 'Tanto faz']
      }
    },
    {
      id: 'kit-pinceis', cat: 'acessorios', preco: 89.9, img: 'prod-pinceis.webp',
      nome: 'Kit de pincéis para esfumado', marca: '',
      desc: 'Pincéis para os mais diversos esfumados nos olhos.',
      pontos: ['Formatos para depositar, esfumar e detalhar']
    },
    {
      id: 'esponja', cat: 'acessorios', preco: 19.9, img: 'prod-esponja.webp',
      nome: 'Esponja de maquiagem', marca: '',
      desc: 'Esponja antiga acumula resíduos e oleosidade. Trocar faz diferença no acabamento da pele.',
      pontos: ['Para base, corretivo e produtos cremosos']
    },
    {
      id: 'kit-presente', cat: 'kits', selo: 'Presente', preco: 149.9, img: 'prod-kit.webp',
      nome: 'Kit presente Condessa', marca: '',
      desc: 'Kits pensados para presentear em datas especiais, com beleza, carinho e perfume.',
      pontos: ['Montagem conforme a data e a disponibilidade', 'Retirada na loja ou entrega'],
      pergunta: {
        rotulo: 'Ocasião',
        txt: 'O *kit presente* é para qual ocasião?',
        opcoes: ['Aniversário', 'Natal', 'Dia das Mães', 'Outra']
      }
    }
  ];

  /* ===================================================================== */

  var raiz = document.documentElement;
  var comFx = raiz.classList.contains('fx');
  var $ = function (id) { return document.getElementById(id); };
  var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var porId = {};
  PRODUTOS.forEach(function (p, i) { p.ordem = i; porId[p.id] = p; });
  var nomeCat = {};
  CATEGORIAS.forEach(function (c) { nomeCat[c.id] = c.nome; });

  var semAcento = function (s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  };

  var criar = function (tag, classe, texto) {
    var el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  };

  /* ---------- Estado ---------- */
  var estado = { cat: 'todos', busca: '', ordem: 'destaque' };

  /* ---------- Aviso de preço ilustrativo ---------- */
  $('aviso-preco').hidden = !PRECOS_ILUSTRATIVOS;

  /* ---------- Chat de pedidos (sacola + compra pelo WhatsApp) ---------- */
  var chat = window.CondessaChat ? window.CondessaChat({
    produtos: PRODUTOS,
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

  /* ---------- Chips ---------- */
  var chips = $('chips');
  CATEGORIAS.forEach(function (c) {
    var b = criar('button', 'chip', c.nome);
    b.type = 'button';
    b.setAttribute('data-cat', c.id);
    b.setAttribute('aria-pressed', c.id === estado.cat ? 'true' : 'false');
    chips.appendChild(b);
  });

  chips.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-cat]');
    if (!b) return;
    estado.cat = b.getAttribute('data-cat');
    Array.prototype.forEach.call(chips.children, function (c) {
      c.setAttribute('aria-pressed', c === b ? 'true' : 'false');
    });
    desenharGrade();
  });

  /* ---------- Grade ---------- */
  var grade = $('grade');
  var resumo = $('resumo');
  var vazio = $('vazio');

  var filtrar = function () {
    var termo = semAcento(estado.busca.trim());
    var lista = PRODUTOS.filter(function (p) {
      if (estado.cat !== 'todos' && p.cat !== estado.cat) return false;
      if (!termo) return true;
      return semAcento(p.nome + ' ' + p.marca + ' ' + nomeCat[p.cat] + ' ' + p.desc).indexOf(termo) >= 0;
    });
    lista.sort(function (a, b) {
      if (estado.ordem === 'menor') return a.preco - b.preco;
      if (estado.ordem === 'maior') return b.preco - a.preco;
      if (estado.ordem === 'az') return a.nome.localeCompare(b.nome, 'pt-BR');
      return a.ordem - b.ordem;
    });
    return lista;
  };

  var miniatura = function (arquivo) { return arquivo.replace(/\.webp$/, '-480.webp'); };

  var ICONE_MAIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

  var cartao = function (p, n) {
    var art = criar('article', 'produto');
    art.style.setProperty('--n', n);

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
    img.sizes = '(min-width: 1320px) 300px, (min-width: 1040px) 23vw, (min-width: 700px) 31vw, 47vw';
    img.srcset = 'assets/img/' + miniatura(p.img) + ' 480w, assets/img/' + p.img + ' 800w';
    img.src = 'assets/img/' + p.img;
    ver.appendChild(img);
    if (p.selo) ver.appendChild(criar('span', 'produto__selo', p.selo));

    var txt = criar('div', 'produto__txt');
    txt.appendChild(criar('p', 'produto__cat', p.marca || nomeCat[p.cat]));
    txt.appendChild(criar('h3', 'produto__nome', p.nome));
    var linha = criar('div', 'produto__linha');
    linha.appendChild(criar('span', 'produto__preco', moeda.format(p.preco)));
    var add = criar('button', 'produto__add');
    add.type = 'button';
    add.setAttribute('data-add', p.id);
    add.setAttribute('aria-label', 'Adicionar ' + p.nome + ' ao pedido no chat');
    add.innerHTML = ICONE_MAIS;
    linha.appendChild(add);
    txt.appendChild(linha);

    art.appendChild(ver);
    art.appendChild(txt);
    return art;
  };

  var desenharGrade = function () {
    var lista = filtrar();
    grade.textContent = '';
    var frag = document.createDocumentFragment();
    lista.forEach(function (p, i) { frag.appendChild(cartao(p, i)); });
    grade.appendChild(frag);
    vazio.hidden = lista.length > 0;
    resumo.textContent = lista.length === 0 ? '' :
      lista.length + (lista.length === 1 ? ' produto' : ' produtos') +
      (estado.cat !== 'todos' ? ' em ' + nomeCat[estado.cat] : '');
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

  var espera;
  $('busca').addEventListener('input', function (ev) {
    estado.busca = ev.target.value;
    clearTimeout(espera);
    espera = setTimeout(desenharGrade, 140);
  });

  $('ordem').addEventListener('change', function (ev) {
    estado.ordem = ev.target.value;
    desenharGrade();
  });

  $('limpar').addEventListener('click', function () {
    estado.cat = 'todos';
    estado.busca = '';
    $('busca').value = '';
    Array.prototype.forEach.call(chips.children, function (c) {
      c.setAttribute('aria-pressed', c.getAttribute('data-cat') === 'todos' ? 'true' : 'false');
    });
    desenharGrade();
  });

  /* ---------- Detalhe ---------- */
  var detalhe = $('detalhe');
  var idDetalhe = null;

  var abrirDetalhe = function (id) {
    var p = porId[id];
    if (!p) return;
    idDetalhe = id;
    $('detalhe-img').src = 'assets/img/' + p.img;
    $('detalhe-img').alt = p.nome + ' (imagem ilustrativa)';
    $('detalhe-cat').textContent = (p.marca ? p.marca + ' · ' : '') + nomeCat[p.cat];
    $('detalhe-nome').textContent = p.nome;
    $('detalhe-desc').textContent = p.desc;
    $('detalhe-preco').textContent = moeda.format(p.preco);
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

  /* ---------- Início ---------- */
  desenharGrade();
})();
