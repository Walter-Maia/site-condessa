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
  var variacoesEdit = []; // cores do produto aberto: { nome, cor, img, fotoNova }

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
    document.querySelector('#dlg-produto .g-mais').open = !!p.pergunta && !(p.variacoes || []).length;
    variacoesEdit = (p.variacoes || []).map(function (v) { return { nome: v.nome, cor: v.cor, img: v.img }; });
    desenharVariacoesEdit();
    $('p-var-caixa').open = variacoesEdit.length > 0;
    preencherPontos($('p-ponto'), false, p.ponto);
    preencherTopicos($('p-topico'), $('p-ponto').value, p.topico);
    $('p-arquivo').value = '';
    $('erro-produto').hidden = true;
    mostrarFoto();
    abrirDe($('dlg-produto'), botao);
    $('dlg-produto').scrollTop = 0;
  };

  /* ---------- Cores e tons do produto ---------- */
  var COR_PADRAO = '#c8a27a';
  var desenharVariacoesEdit = function () {
    var ul = $('p-vars');
    ul.textContent = '';
    variacoesEdit.forEach(function (v, i) {
      var li = criar('li', 'g-var');
      var cor = criar('input');
      cor.type = 'color';
      cor.value = v.cor || COR_PADRAO;
      cor.setAttribute('data-var-cor', i);
      cor.setAttribute('aria-label', 'Cor da opção ' + (i + 1));
      var nome = criar('input');
      nome.type = 'text';
      nome.maxLength = 40;
      nome.placeholder = 'Nome (ex.: Nude 02)';
      nome.value = v.nome;
      nome.autocomplete = 'off';
      nome.setAttribute('data-var-nome', i);
      nome.setAttribute('aria-label', 'Nome da opção ' + (i + 1));
      var foto = criar('label', 'g-var__foto');
      foto.title = 'Foto desta cor (opcional)';
      var arq = criar('input', 'so-leitor');
      arq.type = 'file';
      arq.accept = 'image/*';
      arq.setAttribute('data-var-foto', i);
      arq.setAttribute('aria-label', 'Foto da opção ' + (i + 1) + ' (opcional)');
      foto.appendChild(arq);
      if (v.fotoNova || v.img) {
        var img = new Image();
        img.alt = '';
        img.src = v.fotoNova || Cat.foto({ nome: v.nome || 'C', img: v.img }, true);
        foto.appendChild(img);
      } else {
        foto.appendChild(criar('span', '', 'Foto'));
      }
      li.appendChild(cor);
      li.appendChild(nome);
      li.appendChild(foto);
      li.appendChild(botaoIcone('lixo', 'Tirar a opção ' + (v.nome || i + 1), { 'var-tirar': i }, 'g-acao--perigo'));
      ul.appendChild(li);
    });
  };
  $('p-vars').addEventListener('input', function (ev) {
    var i = ev.target.getAttribute('data-var-nome') || ev.target.getAttribute('data-var-cor');
    if (i === null) return;
    var v = variacoesEdit[+i];
    if (ev.target.hasAttribute('data-var-nome')) v.nome = ev.target.value;
    else v.cor = ev.target.value;
  });
  $('p-vars').addEventListener('change', function (ev) {
    var i = ev.target.getAttribute('data-var-foto');
    if (i === null || !ev.target.files[0]) return;
    reduzir(ev.target.files[0]).then(function (dados) {
      variacoesEdit[+i].fotoNova = dados;
      desenharVariacoesEdit();
    }, function (e) { erroProduto(e.message); });
  });
  $('p-vars').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-var-tirar]');
    if (!b) return;
    variacoesEdit.splice(+b.getAttribute('data-var-tirar'), 1);
    desenharVariacoesEdit();
  });
  $('p-var-nova').addEventListener('click', function () {
    variacoesEdit.push({ nome: '', cor: COR_PADRAO, img: '' });
    desenharVariacoesEdit();
    var campos = $('p-vars').querySelectorAll('[data-var-nome]');
    campos[campos.length - 1].focus();
  });

  $('novo-produto').addEventListener('click', function (ev) { abrirProduto(null, null, null, ev.currentTarget); });
  $('p-ponto').addEventListener('change', function () { preencherTopicos($('p-topico'), $('p-ponto').value); });
  $('p-nome').addEventListener('input', mostrarFoto);
  $('p-tirar-foto').addEventListener('click', function () { fotoNova = ''; $('p-arquivo').value = ''; mostrarFoto(); });

  // Reduz a foto no próprio navegador, WebP (ou JPEG onde não houver):
  // quadrada de 800 px (produto) ou em pé, 720 × 900 (procedimento do Studio).
  var reduzir = function (arquivo, emPe) {
    return new Promise(function (ok, erro) {
      if (!/^image\//.test(arquivo.type)) { erro(new Error('Escolha um arquivo de imagem.')); return; }
      var url = URL.createObjectURL(arquivo);
      var img = new Image();
      img.onload = function () {
        var razao = emPe ? 4 / 5 : 1;
        var W = img.naturalWidth, H = img.naturalHeight;
        var cw = Math.min(W, H * razao), ch = cw / razao;
        var largura = Math.round(Math.min(emPe ? 720 : 800, cw));
        var altura = Math.round(largura / razao);
        var tela = document.createElement('canvas');
        tela.width = largura;
        tela.height = altura;
        var ctx = tela.getContext('2d');
        ctx.fillStyle = '#fcfaf6';
        ctx.fillRect(0, 0, largura, altura);
        ctx.drawImage(img, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, largura, altura);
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
    var subirCores = Promise.all(variacoesEdit.map(function (v) {
      return v.fotoNova ? Cat.enviarFoto(v.fotoNova).then(function (img) { v.img = img; delete v.fotoNova; }) : null;
    }));
    Promise.all([subir, subirCores]).then(function (r) {
      var img = r[0];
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

      p.variacoes = variacoesEdit.filter(function (v) { return v.nome.trim(); }).map(function (v) {
        return { nome: v.nome.trim(), cor: v.cor || '', img: v.img || '' };
      });
      var rotulo = $('p-rotulo').value.trim();
      var opcoes = $('p-opcoes').value.split(',').map(function (o) { return o.trim(); }).filter(Boolean).slice(0, 10);
      // com cores cadastradas, a pergunta do chat é a escolha entre elas
      if (p.variacoes.length) {
        rotulo = rotulo || 'Cor';
        opcoes = p.variacoes.slice(0, 9).map(function (v) { return v.nome; }).concat(['Escolho no atendimento']);
      }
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
     STUDIO: procedimentos da agenda e da página do Studio
     A base fica em assets/data/agenda.json; o que a gerente muda vai em
     cat.agenda.modos (como marcar) e cat.agenda.servicos (texto, preço, foto e os criados aqui).
     ===================================================================== */

  var MODOS = [
    ['online', 'Agenda online'],
    ['whatsapp', 'Só pelo WhatsApp'],
    ['avaliacao', 'Com avaliação antes'],
    ['oculto', 'Fora do site']
  ];

  var servicosStudio = function () { return agendaStudio ? Cat.studio(agendaStudio, cat.agenda) : []; };
  var servicoStudio = function (id) { return servicosStudio().filter(function (s) { return s.id === id; })[0] || null; };
  var categoriaStudio = function (id) { return agendaStudio.categorias.filter(function (c) { return c.id === id; })[0] || null; };
  // a foto que o procedimento tem sem a mudança da gerente
  var fotoOriginal = function (id, catId) {
    var b = agendaStudio.servicos.filter(function (s) { return s.id === id; })[0];
    return b ? b.img : (categoriaStudio(catId) || {}).img || '';
  };

  var resumoServico = function (s) {
    var preco = s.semPreco ? 'preço não aparece no site' : (s.aPartir ? 'a partir de ' : '') + moeda.format(s.preco);
    return s.minutos + ' min · ' + preco + (s.novo ? ' · criado por você' : s.editado ? ' · editado' : '');
  };

  var desenharAgenda = function () {
    var av = cat.agenda.avaliacao;
    $('av-preco').value = precoTexto(av.preco);
    $('av-minutos').value = av.minutos;
    $('av-trinks').value = av.trinksId || '';
    $('av-abate').checked = av.abate !== false;

    var area = $('g-servicos');
    area.textContent = '';
    $('agenda-erro').hidden = !!agendaStudio || agendaStudio === null;
    $('studio-resumo').textContent = '';
    if (!agendaStudio) return;
    var lista = servicosStudio();
    var visiveis = lista.filter(function (s) { return s.modo !== 'oculto'; });
    var exemplos = visiveis.filter(function (s) { return s.exemplo; }).length;
    $('studio-resumo').textContent = plural(visiveis.length, 'procedimento no site', 'procedimentos no site') +
      ' · ' + plural(lista.length - visiveis.length, 'fora do site', 'fora do site') +
      (exemplos ? ' · ' + plural(exemplos, 'com preço de exemplo', 'com preço de exemplo') : '');

    agendaStudio.categorias.forEach(function (c) {
      // os que estão no site primeiro; os de fora, no fim do tópico
      var servicos = lista.filter(function (s) { return s.cat === c.id && s.modo !== 'oculto'; })
        .concat(lista.filter(function (s) { return s.cat === c.id && s.modo === 'oculto'; }));
      var bloco = criar('section', 'g-studio-cat');
      var cab = criar('div', 'g-studio-cat__cab');
      cab.appendChild(criar('h2', '', c.nome));
      var novo = criar('button', 'g-mini__novo', '+ Novo procedimento em ' + c.nome);
      novo.type = 'button';
      novo.setAttribute('data-novo-servico', c.id);
      cab.appendChild(novo);
      bloco.appendChild(cab);
      servicos.forEach(function (s) {
        var nome = s.nome + (s.sub ? ' · ' + s.sub : '');
        var linha = criar('div', 'g-serv' + (s.modo === 'oculto' ? ' is-oculto' : ''));
        var img = new Image();
        img.src = s.img;
        img.alt = '';
        img.width = 40;
        img.height = 50;
        img.loading = 'lazy';
        img.className = 'g-serv__foto';
        linha.appendChild(img);
        var txt = criar('div', 'g-serv__txt');
        txt.appendChild(criar('b', '', nome));
        txt.appendChild(criar('span', '', resumoServico(s)));
        if (s.exemplo) txt.appendChild(criar('em', 'g-etiqueta', 'preço de exemplo'));
        linha.appendChild(txt);
        var rotulo = criar('label', 'ordem');
        rotulo.appendChild(criar('span', 'so-leitor', 'Como marcar ' + nome));
        var sel = criar('select');
        MODOS.forEach(function (m) { sel.appendChild(new Option(m[1], m[0])); });
        sel.value = s.modo;
        sel.setAttribute('data-servico', s.id);
        sel.setAttribute('data-modo', sel.value);
        rotulo.appendChild(sel);
        linha.appendChild(rotulo);
        linha.appendChild(botaoIcone('editar', 'Editar ' + nome, { 'editar-servico': s.id }));
        bloco.appendChild(linha);
      });
      area.appendChild(bloco);
    });
  };

  $('g-servicos').addEventListener('change', function (ev) {
    var sel = ev.target.closest('select[data-servico]');
    if (!sel) return;
    var s = servicoStudio(sel.getAttribute('data-servico'));
    if (!s) return;
    // guarda só o que difere do modo de agenda.json
    if (sel.value === s.modoBase) delete cat.agenda.modos[s.id];
    else cat.agenda.modos[s.id] = sel.value;
    sel.setAttribute('data-modo', sel.value);
    sel.closest('.g-serv').classList.toggle('is-oculto', sel.value === 'oculto');
    gravar();
  });

  $('g-servicos').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-novo-servico], [data-editar-servico]');
    if (!b) return;
    if (b.hasAttribute('data-novo-servico')) abrirServico(null, b.getAttribute('data-novo-servico'), b);
    else abrirServico(b.getAttribute('data-editar-servico'), null, b);
  });

  /* ---------- Ficha do procedimento ---------- */
  var emServico = null;   // procedimento aberto (já com as mudanças), ou um novo
  var fotoServicoNova;    // undefined = não mexeu; '' = volta à original; data URL = foto escolhida

  var mostrarFotoServico = function () {
    var original = fotoOriginal(emServico.id, $('s-cat').value || emServico.cat);
    var atual = fotoServicoNova === '' ? original : fotoServicoNova || (emServico.novo || !emServico.id ? emServico.img || original : emServico.img);
    $('s-foto').src = Cat.fotoServico(atual);
    $('s-foto-original').hidden = Cat.fotoServico(atual) === Cat.fotoServico(original);
  };

  var erroServico = function (texto, campo) {
    $('erro-servico').textContent = texto;
    $('erro-servico').hidden = false;
    if (campo) campo.focus();
  };

  var abrirServico = function (id, catId, botao) {
    if (!agendaStudio) return;
    var s = id ? servicoStudio(id) : { id: null, cat: catId, nome: '', sub: '', preco: null, minutos: 60, desc: '', img: '', trinksId: 0, aPartir: false, semPreco: false, novo: true };
    if (!s) return;
    emServico = s;
    fotoServicoNova = undefined;
    var c = categoriaStudio(s.cat);
    $('dlg-servico-titulo').textContent = id ? 'Editar procedimento' : 'Novo procedimento' + (c ? ' em ' + c.nome : '');
    $('s-nome').value = s.nome;
    $('s-sub').value = s.sub || '';
    $('s-preco').value = s.preco == null ? '' : precoTexto(s.preco);
    $('s-minutos').value = s.minutos;
    $('s-desc').value = s.desc || '';
    $('s-trinks').value = s.trinksId || '';
    $('s-apartir').checked = !!s.aPartir;
    $('s-sempreco').checked = !!s.semPreco;
    var sel = $('s-cat');
    sel.textContent = '';
    agendaStudio.categorias.forEach(function (x) { sel.appendChild(new Option(x.nome, x.id)); });
    sel.value = s.cat;
    $('s-cat-campo').hidden = !!id;
    var desfazer = $('s-desfazer');
    desfazer.hidden = !(id && (s.novo || s.editado));
    desfazer.textContent = s.novo ? 'Excluir' : 'Voltar ao original';
    $('s-arquivo').value = '';
    $('erro-servico').hidden = true;
    mostrarFotoServico();
    abrirDe($('dlg-servico'), botao);
    $('dlg-servico').scrollTop = 0;
  };

  $('s-cat').addEventListener('change', mostrarFotoServico);
  $('s-foto-original').addEventListener('click', function () { fotoServicoNova = ''; $('s-arquivo').value = ''; mostrarFotoServico(); });
  $('s-arquivo').addEventListener('change', function (ev) {
    var arquivo = ev.target.files[0];
    if (!arquivo) return;
    reduzir(arquivo, true).then(function (dados) {
      fotoServicoNova = dados;
      $('erro-servico').hidden = true;
      mostrarFotoServico();
    }, function (e) { erroServico(e.message); });
  });

  $('s-desfazer').addEventListener('click', function () {
    var s = emServico;
    fecharPara($('dlg-servico'));
    var titulo = s.novo ? 'Excluir “' + s.nome + '”?' : 'Voltar “' + s.nome + '” ao original?';
    var texto = s.novo ? 'O procedimento sai da agenda e da página do Studio.' : 'Nome, preço, duração, descrição e foto voltam a ser os que vieram com o site.';
    confirmar(titulo, texto, s.novo ? 'Excluir' : 'Voltar ao original').then(function (sim) {
      if (!sim) return;
      delete cat.agenda.servicos[s.id];
      if (s.novo) delete cat.agenda.modos[s.id];
      desenharAgenda();
      avisar(s.novo ? 'Procedimento excluído' : 'Procedimento voltou ao original');
      gravar();
    });
  });

  $('form-servico').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nome = $('s-nome').value.trim();
    var semPreco = $('s-sempreco').checked;
    var preco = $('s-preco').value.trim() === '' && semPreco ? 0 : precoDe($('s-preco').value);
    var minutos = parseInt($('s-minutos').value, 10);
    if (!nome) { erroServico('Dê um nome ao procedimento.', $('s-nome')); return; }
    if (isNaN(preco)) { erroServico('Confira o preço. Exemplo: 150,00', $('s-preco')); return; }
    if (!(minutos >= 10 && minutos <= 600)) { erroServico('A duração fica entre 10 e 600 minutos.', $('s-minutos')); return; }

    var botao = $('s-salvar');
    botao.disabled = true;
    var subir = fotoServicoNova ? Cat.enviarFoto(fotoServicoNova) : Promise.resolve(fotoServicoNova);
    subir.then(function (img) {
      var s = emServico;
      var id = s.id || Cat.novoId(nome, servicosStudio().map(function (x) { return x.id; }));
      var a = cat.agenda.servicos[id] || {};
      if (!s.id) a.cat = $('s-cat').value;
      a.nome = nome;
      a.sub = $('s-sub').value.trim();
      a.desc = $('s-desc').value.trim();
      a.preco = preco;
      a.minutos = minutos;
      a.trinksId = parseInt($('s-trinks').value.replace(/\D/g, ''), 10) || 0;
      a.aPartir = $('s-apartir').checked;
      a.semPreco = semPreco;
      if (img === '') delete a.img;
      else if (img !== undefined) a.img = img;
      cat.agenda.servicos[id] = a;
      fecharPara($('dlg-servico'));
      desenharAgenda();
      avisar(s.id ? 'Procedimento atualizado' : 'Procedimento criado: já está na agenda e no Studio');
      return gravar();
    }, function (e) {
      erroServico(e.message);
    }).then(function () { botao.disabled = false; });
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
  // o que o módulo da loja ligada ao marketplace (gerente-loja.js) reaproveita daqui
  window.CondessaGerente = {
    $: $, criar: criar, moeda: moeda, semAcento: semAcento, botaoIcone: botaoIcone,
    avisar: avisar, confirmar: confirmar, pedirNome: pedirNome, abrirDe: abrirDe, fecharPara: fecharPara,
    reduzir: function (arquivo) { return reduzir(arquivo); }, precoDe: precoDe, precoTexto: precoTexto,
    abrirAba: abrirAba, mostrarEntrada: function (recado) { mostrarEntrada(recado); }
  };
  abas.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-aba]');
    if (b) abrirAba(b.getAttribute('data-aba'));
  });
  abas.addEventListener('keydown', function (ev) {
    var lista = Array.prototype.slice.call(abas.children).filter(function (b) { return !b.hidden; });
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

  var mostrarCriacao = function () {
    $('carregando').hidden = true;
    $('painel').hidden = true;
    $('entrada').hidden = true;
    $('sair').hidden = true;
    $('trocar-senha').hidden = true;
    $('criacao').hidden = false;
    $('senha-nova').focus();
  };

  var mostrarEntrada = function (recado) {
    Array.prototype.forEach.call(document.querySelectorAll('dialog[open]'), function (d) { d.close(); });
    $('carregando').hidden = true;
    $('painel').hidden = true;
    $('criacao').hidden = true;
    $('sair').hidden = true;
    $('trocar-senha').hidden = true;
    $('entrada').hidden = false;
    $('erro-entrada').textContent = recado || '';
    $('erro-entrada').hidden = !recado;
    $('senha').value = '';
    $('senha').focus();
  };

  var mostrarPainel = function () {
    $('carregando').hidden = true;
    $('entrada').hidden = true;
    $('criacao').hidden = true;
    $('painel').hidden = false;
    $('aviso-demo').hidden = Cat.modo() === 'real';
    $('sair').hidden = Cat.modo() !== 'real';
    $('trocar-senha').hidden = Cat.modo() !== 'real';
    desenharTudo();
    // loja ligada ao marketplace: as abas Produtos, Pedidos e Integração tomam o lugar do Catálogo
    var naLoja = window.CondessaGerenteLoja && window.CondessaGerenteLoja.iniciar();
    if (!naLoja) abrirAba('pontos');
    // agenda do Studio pelo concentrador: a aba Agenda mostra quem vem no dia
    if (window.CondessaGerenteAgenda) window.CondessaGerenteAgenda.iniciar();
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

  // "Mostrar a senha": troca os campos entre pontinhos e texto
  Array.prototype.forEach.call(document.querySelectorAll('[data-ver]'), function (caixa) {
    caixa.addEventListener('change', function () {
      caixa.getAttribute('data-ver').split(' ').forEach(function (id) { $(id).type = caixa.checked ? 'text' : 'password'; });
    });
  });

  // Confere a senha nova antes de mandar. Devolve o recado de erro ou ''.
  var senhaRuim = function (nova, repetida) {
    if (nova.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (nova !== repetida) return 'As duas senhas não estão iguais.';
    return '';
  };
  var limparSenhas = function (form) {
    Array.prototype.forEach.call(form.querySelectorAll('input[type="password"], input[type="text"]:not([hidden])'), function (c) { c.value = ''; c.type = 'password'; });
    Array.prototype.forEach.call(form.querySelectorAll('[data-ver]'), function (c) { c.checked = false; });
  };

  $('form-criacao').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var erro = $('erro-criacao');
    var falha = function (texto) { erro.textContent = texto; erro.hidden = false; };
    var ruim = senhaRuim($('senha-nova').value, $('senha-nova2').value);
    if (ruim) { falha(ruim); return; }
    var botao = ev.target.querySelector('button[type="submit"]');
    botao.disabled = true;
    Cat.criarSenha($('senha-nova').value).then(function () {
      limparSenhas(ev.target);
      erro.hidden = true;
      // agora o catálogo é o do servidor, não mais o deste navegador
      return Cat.carregar().then(function (r) { cat = r.catalogo; mostrarPainel(); avisar('Senha criada. A gerência está protegida.'); });
    }, function (e) {
      if (e.codigo === 'existe') { Cat.carregar().then(function (r) { cat = r.catalogo; mostrarEntrada(e.message); }); return; }
      falha(e.message);
    }).then(function () { botao.disabled = false; });
  });

  $('trocar-senha').addEventListener('click', function () {
    limparSenhas($('form-senha'));
    $('erro-senha').hidden = true;
    abrirDe($('dlg-senha'), $('trocar-senha'));
    $('troca-atual').focus();
  });

  $('form-senha').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var erro = $('erro-senha');
    var falha = function (texto) { erro.textContent = texto; erro.hidden = false; };
    if (!$('troca-atual').value) { falha('Digite a senha atual.'); return; }
    var ruim = senhaRuim($('troca-nova').value, $('troca-nova2').value);
    if (ruim) { falha(ruim); return; }
    var botao = ev.target.querySelector('button[type="submit"]');
    botao.disabled = true;
    Cat.trocarSenha($('troca-atual').value, $('troca-nova').value).then(function () {
      fecharPara($('dlg-senha'));
      limparSenhas(ev.target);
      avisar('Senha trocada');
    }, function (e) {
      if (e.codigo === 'sessao') { mostrarEntrada('Sua sessão terminou. Entre de novo para continuar.'); return; }
      falha(e.message);
    }).then(function () { botao.disabled = false; });
  });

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
    if (Cat.semSenha()) mostrarCriacao();
    else if (dentro) mostrarPainel();
    else mostrarEntrada();
  });
})();
