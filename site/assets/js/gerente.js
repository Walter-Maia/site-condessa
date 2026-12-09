/* Gerência: a gerente cadastra produtos e preços, cria pontos (abas da loja) e
   tópicos, e escolhe como cada procedimento do Studio pode ser marcado.

   Tudo fica em um documento só, o catálogo de catalogo.js. Cada mudança grava o
   catálogo inteiro: no servidor (com senha) ou, em demonstração, neste navegador. */
(function () {
  'use strict';

  var Cat = window.CondessaCatalogo;
  var $ = function (id) { return document.getElementById(id); };
  var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  var criar = function (tag, classe, texto) {
    var el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  };
  var semAcento = function (s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  };
  var plural = function (n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };

  var ICONES = {
    editar: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    olho: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    olhoFechado: '<path d="M3 4l18 16M6.2 7.6C3.8 9.4 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1M10 5.8c.6-.2 1.3-.3 2-.3 6 0 9.5 6.5 9.5 6.5s-.8 1.5-2.3 3"/>',
    lixo: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9L17.5 7M10 10.5v5.5M14 10.5v5.5"/>',
    sobe: '<path d="M6 14.5l6-6 6 6"/>',
    desce: '<path d="M6 9.5l6 6 6-6"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    menos: '<path d="M5 12h14"/>'
  };
  var botaoIcone = function (icone, rotulo, dados, classe) {
    var b = criar('button', 'g-acao' + (classe ? ' ' + classe : ''));
    b.type = 'button';
    b.setAttribute('aria-label', rotulo);
    b.title = rotulo;
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONES[icone] + '</svg>'; // ícone fixo, sem dados externos
    for (var k in dados) b.setAttribute('data-' + k, dados[k]);
    return b;
  };

  // com animações (fora do modo de movimento reduzido)
  var animado = document.documentElement.classList.contains('fx') && 'animate' in Element.prototype;

  /* ---------- Estado ---------- */
  var cat = null;          // catálogo em edição
  var agendaStudio = null; // assets/data/agenda.json (só leitura)
  var filtro = { busca: '' };

  var ponto = function (id) { return cat.pontos.filter(function (p) { return p.id === id; })[0] || null; };
  var topico = function (p, id) { return p ? p.topicos.filter(function (t) { return t.id === id; })[0] || null : null; };
  var produto = function (id) { return cat.produtos.filter(function (p) { return p.id === id; })[0] || null; };
  var quantos = function (pontoId, topicoId) {
    return cat.produtos.filter(function (p) { return p.ponto === pontoId && (topicoId === undefined || p.topico === topicoId); }).length;
  };

  /* ---------- Avisos e diálogos ---------- */
  var tempoAviso;
  var avisar = function (texto, erro) {
    var el = $('aviso');
    el.textContent = texto;
    el.classList.toggle('is-erro', !!erro);
    el.hidden = false;
    clearTimeout(tempoAviso);
    tempoAviso = setTimeout(function () { el.hidden = true; }, erro ? 7000 : 2600);
  };

  /* A ficha do produto abre crescendo a partir do botão clicado (o lápis, por exemplo)
     e volta para ele ao fechar. Sem animação (movimento reduzido), abre direto. */
  var CURVA = 'cubic-bezier(0.22, 0.8, 0.2, 1)';
  var origemDe = function (d, botao) {
    var r = d.getBoundingClientRect();
    var o = botao && botao.isConnected ? botao.getBoundingClientRect() : null;
    if (!o || !o.width) return null;
    return (o.left + o.width / 2 - r.left) + 'px ' + (o.top + o.height / 2 - r.top) + 'px';
  };
  var abrirDe = function (d, botao) {
    d.botaoOrigem = botao || null;
    d.showModal();
    if (!animado) return;
    var origem = origemDe(d, botao);
    d.style.transformOrigin = origem || '50% 40%';
    d.animate([
      { opacity: 0, transform: origem ? 'scale(0.18)' : 'translateY(24px) scale(0.96)' },
      { opacity: 1, transform: 'none' }
    ], { duration: 460, easing: CURVA });
    Array.prototype.forEach.call(d.querySelectorAll('.g-form > *'), function (el, i) {
      el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, delay: 140 + Math.min(i, 8) * 35, easing: CURVA, fill: 'backwards' });
    });
  };
  var fecharPara = function (d) {
    if (!d.open || d.fechando) return;
    if (!animado) { d.close(); return; }
    d.fechando = true;
    var origem = origemDe(d, d.botaoOrigem);
    if (origem) d.style.transformOrigin = origem;
    d.classList.add('is-saindo');
    var fim = function () { d.fechando = false; d.classList.remove('is-saindo'); d.close(); };
    var a = d.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: origem ? 'scale(0.18)' : 'translateY(16px) scale(0.97)' }
    ], { duration: 260, easing: 'cubic-bezier(0.5, 0, 0.8, 0.3)' });
    a.onfinish = fim;
    a.oncancel = fim;
  };

  Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (d) {
    d.addEventListener('click', function (ev) {
      if (ev.target === d || ev.target.closest('[data-fechar]')) fecharPara(d);
    });
    // Esc também fecha com a transição
    d.addEventListener('cancel', function (ev) { if (animado) { ev.preventDefault(); fecharPara(d); } });
  });

  // Pergunta de sim ou não. Resolve true só quando a pessoa confirma.
  var confirmar = function (titulo, texto, rotulo) {
    var d = $('dlg-confirma');
    $('dlg-confirma-titulo').textContent = titulo;
    $('dlg-confirma-txt').textContent = texto;
    $('dlg-confirma-sim').textContent = rotulo || 'Excluir';
    return new Promise(function (ok) {
      var sim = false;
      $('dlg-confirma-sim').onclick = function () { sim = true; fecharPara(d); };
      d.onclose = function () { ok(sim); };
      abrirDe(d);
    });
  };

  // Pede um nome. Resolve o texto digitado ou null se a pessoa desistir.
  var pedirNome = function (titulo, rotulo, valor) {
    var d = $('dlg-texto');
    var campo = $('dlg-texto-campo');
    $('dlg-texto-titulo').textContent = titulo;
    $('dlg-texto-rotulo').textContent = rotulo;
    campo.value = valor || '';
    return new Promise(function (ok) {
      var texto = null;
      $('form-texto').onsubmit = function (ev) {
        ev.preventDefault();
        if (!campo.value.trim()) { campo.focus(); return; }
        texto = campo.value.trim();
        fecharPara(d);
      };
      d.onclose = function () { ok(texto); };
      abrirDe(d);
      campo.select();
    });
  };

  /* ---------- Gravar ---------- */
  var fila = Promise.resolve();
  var pendentes = 0;

  var gravar = function () {
    pendentes++;
    $('salvo').textContent = 'Salvando…';
    fila = fila.then(function () {
      return Cat.salvar(cat);
    }).then(function (rev) {
      cat.rev = rev;
      if (--pendentes === 0) $('salvo').textContent = 'Tudo salvo ✓';
    }, function (e) {
      pendentes--;
      $('salvo').textContent = 'Não salvou';
      if (e.codigo === 'sessao') { mostrarEntrada('Sua sessão terminou. Entre de novo para continuar.'); return; }
      avisar(e.message, true);
      // outro aparelho gravou antes: traz a versão mais nova
      if (e.codigo === 'conflito') Cat.carregar().then(function (r) { cat = r.catalogo; desenharTudo(); });
    });
    return fila;
  };

  /* =====================================================================
     PRODUTOS
     ===================================================================== */

  var preencherPontos = function (select, comTodos, valor) {
    select.textContent = '';
    if (comTodos) select.appendChild(new Option('Todos os pontos', ''));
    cat.pontos.forEach(function (p) { select.appendChild(new Option(p.nome, p.id)); });
    select.value = valor && ponto(valor) ? valor : (comTodos ? '' : (cat.pontos[0] ? cat.pontos[0].id : ''));
  };

  var preencherTopicos = function (select, pontoId, valor) {
    var p = ponto(pontoId);
    select.textContent = '';
    (p ? p.topicos : []).forEach(function (t) { select.appendChild(new Option(t.nome, t.id)); });
    if (valor && topico(p, valor)) select.value = valor;
  };

  // A busca filtra os produtos dentro dos cartões de cada ponto.
  $('g-busca').addEventListener('input', function (ev) { filtro.busca = ev.target.value; desenharPontos(); });

  /* ---------- Formulário de produto ---------- */
  var emEdicao = null;   // produto aberto no formulário, ou null para um novo
  var fotoNova;          // undefined = não mexeu; '' = tirou a foto; data URL = foto escolhida

  var precoDe = function (texto) {
    var t = String(texto).replace(/[^\d.,]/g, '');
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    var v = parseFloat(t);
    return isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : NaN;
  };
  var precoTexto = function (v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  // '' = sem controle de estoque (null); senão, inteiro de 0 a 9999
  var estoqueDe = function (texto) {
    var n = parseInt(String(texto).replace(/\D/g, ''), 10);
    return isNaN(n) ? null : Math.min(n, 9999);
  };

  var mostrarFoto = function () {
    var p = { nome: $('p-nome').value || 'C', img: fotoNova !== undefined ? fotoNova : (emEdicao ? emEdicao.img : '') };
    $('p-foto').src = Cat.foto(p, true);
    $('p-tirar-foto').hidden = !p.img;
  };

  var abrirProduto = function (id, noPonto, noTopico, botao) {
    if (!cat.pontos.some(function (p) { return p.topicos.length; })) {
      avisar('Antes, crie um ponto e um tópico na aba “Pontos e tópicos”.', true);
      return;
    }
    emEdicao = id ? produto(id) : null;
    fotoNova = undefined;
    var p = emEdicao || { nome: '', marca: '', selo: '', desc: '', pontos: [], preco: null, ponto: noPonto, topico: noTopico, ativo: true, estoque: null };
    $('dlg-produto-titulo').textContent = emEdicao ? 'Editar produto' : 'Novo produto';
    $('p-nome').value = p.nome;
    $('p-marca').value = p.marca || '';
    $('p-selo').value = p.selo || '';
    $('p-desc').value = p.desc || '';
    $('p-destaques').value = (p.pontos || []).join('\n');
    $('p-preco').value = p.preco == null ? '' : precoTexto(p.preco);
    $('p-ativo').checked = p.ativo !== false;
    $('p-estoque').value = typeof p.estoque === 'number' ? p.estoque : '';
    $('p-rotulo').value = p.pergunta ? p.pergunta.rotulo : '';
    $('p-opcoes').value = p.pergunta ? p.pergunta.opcoes.join(', ') : '';
    document.querySelector('#dlg-produto .g-mais').open = !!p.pergunta;
    preencherPontos($('p-ponto'), false, p.ponto);
    preencherTopicos($('p-topico'), $('p-ponto').value, p.topico);
    $('p-arquivo').value = '';
    $('erro-produto').hidden = true;
    mostrarFoto();
    abrirDe($('dlg-produto'), botao);
    $('dlg-produto').scrollTop = 0;
  };

  $('novo-produto').addEventListener('click', function (ev) { abrirProduto(null, null, null, ev.currentTarget); });
  $('p-ponto').addEventListener('change', function () { preencherTopicos($('p-topico'), $('p-ponto').value); });
  $('p-nome').addEventListener('input', mostrarFoto);
  $('p-tirar-foto').addEventListener('click', function () { fotoNova = ''; $('p-arquivo').value = ''; mostrarFoto(); });

  // Reduz a foto no próprio navegador: quadrada, 800 px, WebP (ou JPEG onde não houver).
  var reduzir = function (arquivo) {
    return new Promise(function (ok, erro) {
      if (!/^image\//.test(arquivo.type)) { erro(new Error('Escolha um arquivo de imagem.')); return; }
      var url = URL.createObjectURL(arquivo);
      var img = new Image();
      img.onload = function () {
        var lado = Math.min(img.naturalWidth, img.naturalHeight);
        var tam = Math.min(800, lado);
        var tela = document.createElement('canvas');
        tela.width = tela.height = tam;
        var ctx = tela.getContext('2d');
        ctx.fillStyle = '#fcfaf6';
        ctx.fillRect(0, 0, tam, tam);
        ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, tam, tam);
        URL.revokeObjectURL(url);
        var dados = tela.toDataURL('image/webp', 0.82);
        if (dados.indexOf('data:image/webp') !== 0) dados = tela.toDataURL('image/jpeg', 0.85);
        ok(dados);
      };
      img.onerror = function () { URL.revokeObjectURL(url); erro(new Error('Não foi possível abrir essa imagem. Tente outra.')); };
      img.src = url;
    });
  };

  $('p-arquivo').addEventListener('change', function (ev) {
    var arquivo = ev.target.files[0];
    if (!arquivo) return;
    reduzir(arquivo).then(function (dados) {
      fotoNova = dados;
      $('erro-produto').hidden = true;
      mostrarFoto();
    }, function (e) { erroProduto(e.message); });
  });

  var erroProduto = function (texto, campo) {
    $('erro-produto').textContent = texto;
    $('erro-produto').hidden = false;
    if (campo) campo.focus();
  };

  $('form-produto').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nome = $('p-nome').value.trim();
    var preco = precoDe($('p-preco').value);
    if (!nome) { erroProduto('Dê um nome ao produto.', $('p-nome')); return; }
    if (!$('p-topico').value) { erroProduto('Este ponto ainda não tem tópicos. Crie um na aba “Pontos e tópicos”.', $('p-ponto')); return; }
    if (isNaN(preco)) { erroProduto('Confira o preço. Exemplo: 49,90', $('p-preco')); return; }

    var botao = $('p-salvar');
    botao.disabled = true;
    var subir = fotoNova ? Cat.enviarFoto(fotoNova) : Promise.resolve(fotoNova);
    subir.then(function (img) {
      var p = emEdicao;
      if (!p) {
        p = { id: Cat.novoId(nome, cat.produtos.map(function (x) { return x.id; })), img: '' };
        cat.produtos.push(p);
      }
      p.nome = nome;
      p.ponto = $('p-ponto').value;
      p.topico = $('p-topico').value;
      p.preco = preco;
      p.marca = $('p-marca').value.trim();
      p.selo = $('p-selo').value.trim();
      p.desc = $('p-desc').value.trim();
      p.pontos = $('p-destaques').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 8);
      p.ativo = $('p-ativo').checked;
      p.estoque = estoqueDe($('p-estoque').value);
      p.exemplo = false;
      if (img !== undefined) p.img = img;

      var rotulo = $('p-rotulo').value.trim();
      var opcoes = $('p-opcoes').value.split(',').map(function (o) { return o.trim(); }).filter(Boolean).slice(0, 10);
      if (rotulo && opcoes.length) {
        // mantém o texto da pergunta que já existia, se o assunto não mudou
        var txt = p.pergunta && p.pergunta.rotulo === rotulo ? p.pergunta.txt : rotulo + ' de *' + nome + '*: qual você quer?';
        p.pergunta = { rotulo: rotulo, txt: txt, opcoes: opcoes };
      } else {
        delete p.pergunta;
      }

      fecharPara($('dlg-produto'));
      desenharTudo();
      avisar(emEdicao ? 'Produto atualizado' : 'Produto cadastrado: já está na loja');
      return gravar();
    }, function (e) {
      erroProduto(e.message);
    }).then(function () { botao.disabled = false; });
  });

  /* =====================================================================
     PONTOS E TÓPICOS
     ===================================================================== */

  /* Cartões minimizados (só neste navegador) */
  var CHAVE_FECHADOS = 'condessa-gerente-fechados';
  var fechados = {};
  try { fechados = JSON.parse(localStorage.getItem(CHAVE_FECHADOS)) || {}; } catch (e) { /* começa tudo aberto */ }
  var guardarFechados = function () {
    try { localStorage.setItem(CHAVE_FECHADOS, JSON.stringify(fechados)); } catch (e) { /* vale só nesta visita */ }
  };

  var marcarRecolhido = function (cartao, fechado) {
    var botao = cartao.querySelector('[data-recolher]');
    var nome = cartao.querySelector('.g-cartao__titulo').textContent;
    cartao.classList.toggle('is-fechado', fechado);
    cartao.querySelector('.g-cartao__corpo').inert = fechado; // fechado: fora do Tab e do leitor de tela
    botao.setAttribute('aria-expanded', fechado ? 'false' : 'true');
    botao.setAttribute('aria-label', (fechado ? 'Abrir ' : 'Minimizar ') + nome);
    botao.title = fechado ? 'Abrir' : 'Minimizar';
  };

  var atualizarRecolherTodos = function () {
    var algumAberto = cat.pontos.some(function (p) { return !fechados[p.id]; });
    $('recolher-todos').textContent = algumAberto ? 'Minimizar todos' : 'Abrir todos';
    $('recolher-todos').hidden = !cat.pontos.length;
  };

  /* Quando algo muda de lugar (subir, descer, criar, excluir, minimizar), cartões e
     tópicos deslizam da posição antiga para a nova em vez de pular. */
  var posicoes = function () {
    var mapa = {};
    Array.prototype.forEach.call($('g-pontos').querySelectorAll('[data-chave]'), function (el) {
      if (el.offsetParent) mapa[el.getAttribute('data-chave')] = el.getBoundingClientRect();
    });
    return mapa;
  };
  var deslizar = function (antes) {
    if (!animado) return;
    Array.prototype.forEach.call($('g-pontos').querySelectorAll('[data-chave]'), function (el) {
      var de = antes[el.getAttribute('data-chave')];
      var para = el.getBoundingClientRect();
      if (!el.offsetParent) return;
      var opcoes = { duration: 480, easing: 'cubic-bezier(0.22, 0.8, 0.2, 1)' };
      if (!de) {
        el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], opcoes);
        return;
      }
      var dx = de.left - para.left;
      var dy = de.top - para.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], opcoes);
    });
  };

  // Situação do produto em uma linha: preço e o que merece atenção.
  var situacao = function (x) {
    return moeda.format(x.preco) + (x.estoque === 0 ? ' · esgotado' : '') +
      (x.ativo === false ? ' · fora da loja' : '') + (x.img ? '' : ' · sem foto') + (x.exemplo ? ' · exemplo' : '');
  };

  var linhaMini = function (x) {
    var item = criar('li', 'g-mini' + (x.ativo === false ? ' is-oculto' : '') + (x.estoque === 0 ? ' is-esgotado' : ''));
    item.setAttribute('data-produto', x.id);
    var img = new Image();
    img.src = Cat.foto(x, true);
    img.alt = '';
    img.width = 40;
    img.height = 40;
    img.loading = 'lazy';
    item.appendChild(img);
    var txt = criar('span', 'g-mini__txt');
    txt.appendChild(criar('b', '', x.nome));
    txt.appendChild(criar('span', 'g-mini__situacao', situacao(x)));
    item.appendChild(txt);

    // estoque: − campo + (campo vazio = sem controle de estoque)
    var est = criar('span', 'g-estoque');
    est.appendChild(botaoIcone('menos', 'Tirar 1 do estoque de ' + x.nome, { estoque: x.id, para: -1 }));
    var campo = criar('input');
    campo.type = 'text';
    campo.inputMode = 'numeric';
    campo.maxLength = 4;
    campo.placeholder = '–';
    campo.value = typeof x.estoque === 'number' ? x.estoque : '';
    campo.setAttribute('data-estoque-campo', x.id);
    campo.setAttribute('aria-label', 'Quantidade em estoque de ' + x.nome + ' (vazio = sem controle)');
    campo.title = 'Quantidade em estoque (vazio = sem controle)';
    est.appendChild(campo);
    est.appendChild(botaoIcone('mais', 'Pôr 1 no estoque de ' + x.nome, { estoque: x.id, para: 1 }));
    item.appendChild(est);

    var acoes = criar('span', 'g-mini__acoes');
    acoes.appendChild(botaoIcone('editar', 'Editar preço, descrição e foto de ' + x.nome, { editar: x.id }));
    acoes.appendChild(botaoIcone(x.ativo === false ? 'olhoFechado' : 'olho',
      (x.ativo === false ? 'Mostrar na loja: ' : 'Tirar da loja: ') + x.nome, { visivel: x.id }));
    acoes.appendChild(botaoIcone('lixo', 'Excluir ' + x.nome, { excluir: x.id }, 'g-acao--perigo'));
    item.appendChild(acoes);
    return item;
  };

  // Estoque muda sem redesenhar a tela; grava um instante depois do último toque.
  var esperaEstoque;
  var mudarEstoque = function (id, valor) {
    var x = produto(id);
    var item = $('g-pontos').querySelector('[data-produto="' + id + '"]');
    if (!x || !item) return;
    x.estoque = valor;
    item.classList.toggle('is-esgotado', valor === 0);
    item.querySelector('.g-mini__situacao').textContent = situacao(x);
    var campo = item.querySelector('[data-estoque-campo]');
    if (document.activeElement !== campo) campo.value = valor === null ? '' : valor;
    clearTimeout(esperaEstoque);
    esperaEstoque = setTimeout(gravar, 700);
  };

  $('g-pontos').addEventListener('change', function (ev) {
    var campo = ev.target.closest('[data-estoque-campo]');
    if (!campo) return;
    var valor = estoqueDe(campo.value);
    campo.value = valor === null ? '' : valor;
    mudarEstoque(campo.getAttribute('data-estoque-campo'), valor);
  });

  var desenharPontos = function () {
    var area = $('g-pontos');
    var antes = posicoes();
    var termo = semAcento(filtro.busca.trim());
    var achados = 0;
    area.textContent = '';
    cat.pontos.forEach(function (p, i) {
      var visiveis = cat.produtos.filter(function (x) {
        return x.ponto === p.id && (!termo || semAcento(x.nome + ' ' + (x.marca || '')).indexOf(termo) >= 0);
      });
      achados += visiveis.length;
      if (termo && !visiveis.length) return; // na busca, some o ponto sem resultado
      var cartao = criar('article', 'g-cartao');
      cartao.setAttribute('data-chave', 'p:' + p.id);
      var cab = criar('div', 'g-cartao__cab');
      cab.appendChild(botaoIcone('desce', 'Minimizar ' + p.nome, { recolher: p.id }, 'g-recolher'));
      var titulo = criar('h2', 'g-cartao__titulo', p.nome);
      cab.appendChild(titulo);
      cab.appendChild(criar('span', 'g-cartao__resumo', plural(p.topicos.length, 'tópico', 'tópicos') + ' · ' + plural(quantos(p.id), 'produto', 'produtos')));
      var sobe = botaoIcone('sobe', 'Subir ' + p.nome, { 'mover-ponto': p.id, para: -1 });
      var desce = botaoIcone('desce', 'Descer ' + p.nome, { 'mover-ponto': p.id, para: 1 });
      sobe.disabled = i === 0;
      desce.disabled = i === cat.pontos.length - 1;
      cab.appendChild(sobe);
      cab.appendChild(desce);
      cab.appendChild(botaoIcone('editar', 'Renomear ' + p.nome, { 'renomear-ponto': p.id }));
      cab.appendChild(botaoIcone('lixo', 'Excluir ' + p.nome, { 'excluir-ponto': p.id }, 'g-acao--perigo'));
      cartao.appendChild(cab);

      var lista = criar('ul', 'g-topicos');
      p.topicos.forEach(function (t, j) {
        var doTopico = visiveis.filter(function (x) { return x.topico === t.id; });
        if (termo && !doTopico.length) return;
        var bloco = criar('li', 'g-bloco');
        bloco.setAttribute('data-chave', 't:' + p.id + '/' + t.id);
        var li = criar('div', 'g-topico');
        var nome = criar('span', 'g-topico__nome', t.nome);
        nome.appendChild(criar('small', '', plural(quantos(p.id, t.id), 'produto', 'produtos')));
        li.appendChild(nome);
        var ts = botaoIcone('sobe', 'Subir ' + t.nome, { 'mover-topico': t.id, ponto: p.id, para: -1 });
        var td = botaoIcone('desce', 'Descer ' + t.nome, { 'mover-topico': t.id, ponto: p.id, para: 1 });
        ts.disabled = j === 0;
        td.disabled = j === p.topicos.length - 1;
        li.appendChild(ts);
        li.appendChild(td);
        li.appendChild(botaoIcone('editar', 'Renomear ' + t.nome, { 'renomear-topico': t.id, ponto: p.id }));
        li.appendChild(botaoIcone('lixo', 'Excluir ' + t.nome, { 'excluir-topico': t.id, ponto: p.id }, 'g-acao--perigo'));
        bloco.appendChild(li);

        var dentro = criar('div', 'g-dentro');
        var prods = criar('ul', 'g-dentro__lista');
        doTopico.forEach(function (x) { prods.appendChild(linhaMini(x)); });
        dentro.appendChild(prods);
        var mais = criar('button', 'g-mini__novo', '+ Produto em ' + t.nome);
        mais.type = 'button';
        mais.setAttribute('data-novo-produto', t.id);
        mais.setAttribute('data-ponto', p.id);
        dentro.appendChild(mais);
        bloco.appendChild(dentro);
        lista.appendChild(bloco);
      });
      if (!p.topicos.length) lista.appendChild(criar('li', 'g-topicos__vazio', 'Nenhum tópico ainda. Crie o primeiro para poder cadastrar produtos aqui.'));
      // corpo que abre e fecha: a altura anima pela grade (0fr ↔ 1fr)
      var corpo = criar('div', 'g-cartao__corpo');
      var miolo = criar('div', 'g-cartao__miolo');
      miolo.appendChild(lista);
      var novo = criar('button', 'link-seta', 'Novo tópico');
      novo.type = 'button';
      novo.setAttribute('data-novo-topico', p.id);
      miolo.appendChild(novo);
      corpo.appendChild(miolo);
      cartao.appendChild(corpo);
      area.appendChild(cartao);
      marcarRecolhido(cartao, !termo && !!fechados[p.id]); // na busca, tudo aberto
    });
    atualizarRecolherTodos();
    var exemplos = cat.produtos.filter(function (x) { return x.exemplo; }).length;
    var zerados = cat.produtos.filter(function (x) { return x.estoque === 0; }).length;
    $('g-resumo').textContent = (termo ? plural(achados, 'produto encontrado', 'produtos encontrados') : plural(cat.produtos.length, 'produto', 'produtos')) +
      (zerados ? ' · ' + plural(zerados, 'esgotado', 'esgotados') : '') +
      (exemplos ? ' · ' + plural(exemplos, 'é de exemplo', 'são de exemplo') + ' (fictícios, para você trocar pelos seus)' : '');
    $('g-vazio').hidden = !termo || achados > 0;
    deslizar(antes);
  };

  // Minimizar ou abrir sem redesenhar: a altura do cartão anima (grade 0fr ↔ 1fr) e
  // os cartões de baixo acompanham sozinhos, porque a linha da grade encolhe junto.
  var recolher = function (ids, fechar) {
    ids.forEach(function (id) {
      if (fechar) fechados[id] = 1; else delete fechados[id];
      var cartao = $('g-pontos').querySelector('[data-chave="p:' + id + '"]');
      if (cartao) marcarRecolhido(cartao, fechar);
    });
    guardarFechados();
    atualizarRecolherTodos();
  };

  $('recolher-todos').addEventListener('click', function () {
    var algumAberto = cat.pontos.some(function (p) { return !fechados[p.id]; });
    recolher(cat.pontos.map(function (p) { return p.id; }), algumAberto);
  });

  var mover = function (lista, item, para) {
    var i = lista.indexOf(item);
    var j = i + para;
    if (i < 0 || j < 0 || j >= lista.length) return;
    lista.splice(i, 1);
    lista.splice(j, 0, item);
  };

  $('form-ponto').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var campo = $('nome-ponto');
    var nome = campo.value.trim();
    if (!nome) { campo.focus(); return; }
    cat.pontos.push({ id: Cat.novoId(nome, cat.pontos.map(function (p) { return p.id; })), nome: nome, topicos: [] });
    campo.value = '';
    desenharTudo();
    avisar('Ponto criado. Agora adicione os tópicos dele.');
    gravar();
  });

  $('g-pontos').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    var d = function (nome) { return b.getAttribute('data-' + nome); };
    if (d('recolher')) { recolher([d('recolher')], !fechados[d('recolher')]); return; }
    if (d('editar')) { abrirProduto(d('editar'), null, null, b); return; }
    if (d('estoque')) {
      var atual = produto(d('estoque')).estoque;
      mudarEstoque(d('estoque'), Math.min(9999, Math.max(0, (typeof atual === 'number' ? atual : 0) + Number(d('para')))));
      return;
    }
    if (d('visivel')) {
      var pv = produto(d('visivel'));
      pv.ativo = pv.ativo === false;
      desenharPontos();
      gravar();
      return;
    }
    if (d('excluir')) {
      var px = produto(d('excluir'));
      confirmar('Excluir produto?', '“' + px.nome + '” sai da loja e do cadastro. Para só esconder, use o ícone do olho.').then(function (sim) {
        if (!sim) return;
        cat.produtos.splice(cat.produtos.indexOf(px), 1);
        desenharPontos();
        gravar();
      });
      return;
    }
    if (d('novo-produto')) { abrirProduto(null, d('ponto'), d('novo-produto'), b); return; }
    var p = ponto(d('ponto') || d('mover-ponto') || d('renomear-ponto') || d('excluir-ponto') || d('novo-topico'));
    if (!p) return;
    var t = topico(p, d('mover-topico') || d('renomear-topico') || d('excluir-topico'));
    var feito = function () { desenharTudo(); gravar(); };

    if (d('mover-ponto')) { mover(cat.pontos, p, Number(d('para'))); feito(); }
    else if (d('mover-topico')) { mover(p.topicos, t, Number(d('para'))); feito(); }
    else if (d('novo-topico')) {
      pedirNome('Novo tópico em ' + p.nome, 'Nome do tópico').then(function (nome) {
        if (!nome) return;
        p.topicos.push({ id: Cat.novoId(nome, p.topicos.map(function (x) { return x.id; })), nome: nome });
        feito();
      });
    } else if (d('renomear-ponto')) {
      pedirNome('Renomear ponto', 'Nome do ponto', p.nome).then(function (nome) { if (nome) { p.nome = nome.slice(0, 40); feito(); } });
    } else if (d('renomear-topico')) {
      pedirNome('Renomear tópico', 'Nome do tópico', t.nome).then(function (nome) { if (nome) { t.nome = nome; feito(); } });
    } else if (d('excluir-topico')) {
      var nt = quantos(p.id, t.id);
      confirmar('Excluir o tópico “' + t.nome + '”?',
        nt ? 'Atenção: ' + plural(nt, 'produto deste tópico também será excluído', 'produtos deste tópico também serão excluídos') + '. Para guardar, mova antes para outro tópico.' : 'O tópico está vazio e sai da loja.',
        nt ? 'Excluir tópico e ' + plural(nt, 'produto', 'produtos') : 'Excluir').then(function (sim) {
        if (!sim) return;
        cat.produtos = cat.produtos.filter(function (x) { return !(x.ponto === p.id && x.topico === t.id); });
        p.topicos.splice(p.topicos.indexOf(t), 1);
        feito();
      });
    } else if (d('excluir-ponto')) {
      var np = quantos(p.id);
      confirmar('Excluir o ponto “' + p.nome + '”?',
        'A aba ' + p.nome + ' sai da loja com os tópicos dela' + (np ? ' e ' + plural(np, 'produto cadastrado', 'produtos cadastrados') + '. Para guardar os produtos, mova antes para outro ponto.' : '.'),
        np ? 'Excluir ponto e ' + plural(np, 'produto', 'produtos') : 'Excluir').then(function (sim) {
        if (!sim) return;
        cat.produtos = cat.produtos.filter(function (x) { return x.ponto !== p.id; });
        cat.pontos.splice(cat.pontos.indexOf(p), 1);
        feito();
      });
    }
  });

  /* =====================================================================
     AGENDA
     ===================================================================== */

  var MODOS = [
    ['online', 'Agenda online'],
    ['whatsapp', 'Só pelo WhatsApp'],
    ['avaliacao', 'Com avaliação antes'],
    ['oculto', 'Não mostrar na agenda']
  ];

  var desenharAgenda = function () {
    var av = cat.agenda.avaliacao;
    $('av-preco').value = precoTexto(av.preco);
    $('av-minutos').value = av.minutos;
    $('av-trinks').value = av.trinksId || '';
    $('av-abate').checked = av.abate !== false;

    var area = $('g-servicos');
    area.textContent = '';
    $('agenda-erro').hidden = !!agendaStudio || agendaStudio === null;
    if (!agendaStudio) return;
    agendaStudio.categorias.forEach(function (c) {
      var servicos = agendaStudio.servicos.filter(function (s) { return s.cat === c.id; });
      if (!servicos.length) return;
      var bloco = criar('section');
      bloco.appendChild(criar('h2', '', c.nome));
      servicos.forEach(function (s) {
        var linha = criar('div', 'g-serv');
        var txt = criar('div', 'g-serv__txt');
        txt.appendChild(criar('b', '', s.nome + (s.sub ? ' · ' + s.sub : '')));
        txt.appendChild(criar('span', '', s.minutos + ' min · ' + moeda.format(s.preco)));
        linha.appendChild(txt);
        var rotulo = criar('label', 'ordem');
        rotulo.appendChild(criar('span', 'so-leitor', 'Como marcar ' + s.nome));
        var sel = criar('select');
        MODOS.forEach(function (m) { sel.appendChild(new Option(m[1], m[0])); });
        sel.value = cat.agenda.modos[s.id] || 'online';
        sel.setAttribute('data-servico', s.id);
        sel.setAttribute('data-modo', sel.value);
        rotulo.appendChild(sel);
        linha.appendChild(rotulo);
        bloco.appendChild(linha);
      });
      area.appendChild(bloco);
    });
  };

  $('g-servicos').addEventListener('change', function (ev) {
    var sel = ev.target.closest('select[data-servico]');
    if (!sel) return;
    var id = sel.getAttribute('data-servico');
    if (sel.value === 'online') delete cat.agenda.modos[id];
    else cat.agenda.modos[id] = sel.value;
    sel.setAttribute('data-modo', sel.value);
    gravar();
  });

  $('form-avaliacao').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var preco = precoDe($('av-preco').value);
    var minutos = parseInt($('av-minutos').value, 10);
    if (isNaN(preco)) { avisar('Confira o valor da avaliação. Exemplo: 50,00', true); $('av-preco').focus(); return; }
    if (!(minutos >= 10 && minutos <= 480)) { avisar('A duração fica entre 10 e 480 minutos.', true); $('av-minutos').focus(); return; }
    cat.agenda.avaliacao = {
      preco: preco,
      minutos: minutos,
      abate: $('av-abate').checked,
      trinksId: parseInt($('av-trinks').value.replace(/\D/g, ''), 10) || 0
    };
    desenharAgenda();
    avisar('Avaliação atualizada');
    gravar();
  });

  /* =====================================================================
     ABAS, ENTRADA E PARTIDA
     ===================================================================== */

  var abas = $('abas-gerente');
  var abrirAba = function (nome) {
    Array.prototype.forEach.call(abas.children, function (b) {
      var ativa = b.getAttribute('data-aba') === nome;
      b.setAttribute('aria-selected', ativa ? 'true' : 'false');
      b.tabIndex = ativa ? 0 : -1;
      $('tela-' + b.getAttribute('data-aba')).hidden = !ativa;
    });
  };
  abas.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-aba]');
    if (b) abrirAba(b.getAttribute('data-aba'));
  });
  abas.addEventListener('keydown', function (ev) {
    var lista = Array.prototype.slice.call(abas.children);
    var i = lista.indexOf(document.activeElement);
    var alvo = ev.key === 'ArrowRight' ? lista[(i + 1) % lista.length] : ev.key === 'ArrowLeft' ? lista[(i - 1 + lista.length) % lista.length] : null;
    if (i < 0 || !alvo) return;
    ev.preventDefault();
    alvo.focus();
    alvo.click();
  });

  var desenharTudo = function () {
    desenharPontos();
    desenharAgenda();
  };

  var mostrarEntrada = function (recado) {
    $('carregando').hidden = true;
    $('painel').hidden = true;
    $('sair').hidden = true;
    $('entrada').hidden = false;
    $('erro-entrada').textContent = recado || '';
    $('erro-entrada').hidden = !recado;
    $('senha').value = '';
    $('senha').focus();
  };

  var mostrarPainel = function () {
    $('carregando').hidden = true;
    $('entrada').hidden = true;
    $('painel').hidden = false;
    $('aviso-demo').hidden = Cat.modo() === 'real';
    $('sair').hidden = Cat.modo() !== 'real';
    desenharTudo();
  };

  $('form-entrada').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var botao = ev.target.querySelector('button[type="submit"]');
    botao.disabled = true;
    Cat.entrar($('senha').value).then(mostrarPainel, function (e) {
      $('erro-entrada').textContent = e.message;
      $('erro-entrada').hidden = false;
      $('senha').select();
    }).then(function () { botao.disabled = false; });
  });

  $('sair').addEventListener('click', function () { Cat.sair(); mostrarEntrada(); });

  $('restaurar').addEventListener('click', function () {
    confirmar('Voltar ao catálogo de exemplo?', 'Tudo o que foi cadastrado neste navegador é apagado e a loja volta aos produtos de exemplo.', 'Voltar ao exemplo').then(function (sim) {
      if (!sim) return;
      Cat.restaurar();
      Cat.carregar().then(function (r) { cat = r.catalogo; filtro = { busca: '' }; $('g-busca').value = ''; desenharTudo(); avisar('Catálogo de exemplo de volta'); });
    });
  });

  // Procedimentos do Studio (lista da agenda). Sem servidor (file://) a lista não abre.
  fetch('assets/data/agenda.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (j) { agendaStudio = j; }, function () { agendaStudio = false; })
    .then(function () { if (cat) desenharAgenda(); });

  Cat.carregar().then(function (r) {
    cat = r.catalogo;
    return Cat.sessaoValida();
  }).then(function (dentro) {
    if (dentro) mostrarPainel(); else mostrarEntrada();
  });
})();
