/* Chat de pedidos do Shop: demonstração do widget de chat da Siteflux ligado ao WhatsApp.

   A ideia de venda: a cliente escolhe no site, cada + registra o produto na conversa e a
   compra inteira acontece no chat (conferir itens, cor/tom/referência, nome, retirada ou
   entrega, pagamento). O pedido sai pronto para o WhatsApp da loja e a equipe responde ali.
   Nesta prévia as respostas da loja são simuladas (o aviso aparece no topo da conversa e no
   rodapé do chat). Em produção, o widget da Siteflux (OdinChat) entrega a conversa no
   WhatsApp da loja e quem responde é a equipe.

   Estado no navegador (localStorage, por aparelho):
   - condessa-sacola-v1: { idDoProduto: quantidade } — a mesma chave da sacola antiga;
   - condessa-chat-v2: mensagens, etapa da compra e dados do pedido (expira em 3 dias).

   Uso (shop.js): var chat = CondessaChat({ produtos, whatsapp, precosIlustrativos,
   botaoSacola, contador, aoVerProdutos }); chat.adicionar(id, imagemDeOrigem). */
(function () {
  'use strict';

  /* =====================================================================
     CONFIGURAÇÃO DA DEMONSTRAÇÃO
     ===================================================================== */
  var LOJA = 'Condessa Beauty Shop';
  var ENDERECO = 'Rua Belo Horizonte, 273';
  var BAIRRO = 'Centro, Ipatinga';
  var MAPA = 'https://www.google.com/maps/search/?api=1&query=Rua+Belo+Horizonte%2C+273%2C+Centro%2C+Ipatinga+MG';
  var PAGAMENTOS = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro'];
  var CHAVE_SACOLA = 'condessa-sacola-v1';
  var CHAVE_CHAT = 'condessa-chat-v2';
  var VALIDADE = 3 * 24 * 60 * 60 * 1000;
  var MAX_MSGS = 140;

  var FALAS = ['Boa escolha! ✨', 'Anotado! 💄', 'Já separei para você.', 'Ótima escolha!'];

  var ICONE_CHAT = '<svg class="cw-icone" viewBox="0 -6.015 256.01 256.01" aria-hidden="true" focusable="false"><path class="cw-icone__anel2" d="M130.99,243.97C60.15,244.91,4.45,193.35,2.19,126.91-.15,57.8,54.39,2.42,125.02.08c70.55-2.34,128.91,49.53,130.93,117.64,2.05,68.9-53,125.29-124.96,126.25ZM190.62,117.47c-2.08-38.14-30.68-60.88-63.66-59.89-31.83.95-56.54,23.29-59.33,57.33-3.24,39.51,22.01,70.37,59.17,71.61,36.5,1.22,66.13-26.68,63.82-69.06Z"/><path class="cw-icone__anel" d="M128.87,243.97C58.03,244.91,2.33,193.35.07,126.91-2.28,57.8,52.27,2.42,122.9.08c70.55-2.34,128.91,49.53,130.93,117.64,2.05,68.9-53,125.29-124.96,126.25ZM188.5,117.47c-2.08-38.14-30.68-60.88-63.66-59.89-31.83.95-56.54,23.29-59.33,57.33-3.24,39.51,22.01,70.37,59.17,71.61,36.5,1.22,66.13-26.68,63.82-69.06Z"/><path class="cw-icone__balao" d="M55.89,130.08c2.98,25.92,17.15,45.69,39.68,56.39,19.76,9.38,44.6,8.66,66.28-4.59,7.1,9.33,11.94,17.44,18.91,29.82,20.98-53.28,32.98-118.84-20.93-150.23-5.54-3.23-20.36-6.95-26.73-7.52-43.93-3.93-81.99,34.62-77.22,76.13Z"/><g class="cw-icone__pontos"><path d="M105.38,114.98c3.5-1.82,7.61-.37,9.13,2.73s.55,7.38-2.73,8.98c-3.05,1.49-6.91.77-8.69-2.03-2-3.14-1.55-7.68,2.3-9.68Z"/><path d="M122.09,114.98c3.5-1.82,7.61-.37,9.13,2.73,1.54,3.14.55,7.38-2.73,8.98-3.05,1.49-6.91.77-8.69-2.03-2-3.14-1.55-7.68,2.3-9.68Z"/><path d="M138.8,114.98c3.5-1.82,7.61-.37,9.13,2.73,1.54,3.14.55,7.38-2.73,8.98-3.05,1.49-6.91.77-8.69-2.03-2-3.14-1.55-7.68,2.3-9.68Z"/></g></svg>';
  var ICONE = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    baixo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    enviar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h13M12.5 6l6 6-6 6"/></svg>',
    sacola: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8.5h13l-1 11.5h-11zM9 8.5V7a3 3 0 0 1 6 0v1.5"/></svg>',
    zap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2a8.7 8.7 0 0 0-7.5 13.1L3.3 20.7l4.5-1.2A8.7 8.7 0 1 0 12 3.2z"/><path d="M9.2 8.3c.2-.4.4-.4.7-.4h.5c.2 0 .4 0 .5.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c-.1.1-.2.3 0 .5.3.6.8 1.2 1.3 1.6.6.5 1.2.8 1.6 1 .2.1.4 0 .5-.1l.6-.7c.2-.2.3-.2.6-.1l1.6.8c.2.1.4.2.4.4 0 .4-.1 1-.6 1.4-.4.4-1.2.7-1.9.6-.9-.1-2.2-.5-3.6-1.7-1.6-1.4-2.4-3-2.6-3.8-.2-.9.1-1.8.3-2.3z"/></svg>',
    lido: '<svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1 6.5l3 3 6-7M7.5 9.5l1 1 6.5-8"/></svg>'
  };

  window.CondessaChat = function (cfg) {
    var raiz = document.documentElement;
    var comFx = raiz.classList.contains('fx');
    var moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    var ilustrativo = !!cfg.precosIlustrativos;
    var porId = {};
    cfg.produtos.forEach(function (p) { porId[p.id] = p; });
    var telaCheia = window.matchMedia('(max-width: 480px), (max-height: 520px)');
    var temHover = window.matchMedia('(hover: hover) and (pointer: fine)');

    /* ---------- Utilidades ---------- */
    var ler = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
    var gravar = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* vale só nesta visita */ } };
    var criar = function (tag, classe, texto) {
      var el = document.createElement(tag);
      if (classe) el.className = classe;
      if (texto != null) el.textContent = texto;
      return el;
    };
    var semAcento = function (s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var hora = function (t) {
      var d = new Date(t || Date.now());
      return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    };
    var miniatura = function (p) { return cfg.foto ? cfg.foto(p, true) : 'assets/img/' + p.img.replace(/\.webp$/, '-480.webp'); };
    var plural = function (n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };
    // *negrito* (como no WhatsApp) sem innerHTML: o texto da cliente nunca vira HTML
    var escreverTexto = function (alvo, texto) {
      String(texto).split('\n').forEach(function (linha, i) {
        if (i) alvo.appendChild(document.createElement('br'));
        linha.split(/(\*[^*]+\*)/).forEach(function (pedaco) {
          if (!pedaco) return;
          if (/^\*[^*]+\*$/.test(pedaco)) alvo.appendChild(criar('b', '', pedaco.slice(1, -1)));
          else alvo.appendChild(document.createTextNode(pedaco));
        });
      });
    };

    /* ---------- Sacola ---------- */
    var sacola = {};
    // quantas unidades de um produto cabem no pedido (estoque cadastrado pela gerente)
    var limite = function (id) {
      var e = porId[id] && porId[id].estoque;
      return typeof e === 'number' ? Math.min(e, 99) : 99;
    };
    var salva = ler(CHAVE_SACOLA) || {};
    Object.keys(salva).forEach(function (id) {
      var q = parseInt(salva[id], 10);
      if (porId[id] && q > 0 && limite(id) > 0) sacola[id] = Math.min(q, limite(id));
    });
    var salvarSacola = function () { gravar(CHAVE_SACOLA, sacola); };
    var idsSacola = function () { return Object.keys(sacola); };
    var totalItens = function () { return idsSacola().reduce(function (s, id) { return s + sacola[id]; }, 0); };
    var subtotal = function () { return idsSacola().reduce(function (s, id) { return s + sacola[id] * porId[id].preco; }, 0); };

    /* ---------- Conversa ---------- */
    var novoEstado = function (dadosAntigos) {
      return {
        v: 2, criado: Date.now(), msgs: [], opcoes: [], etapa: 'livre', naoLidas: 0,
        conferido: false, notas: {}, dados: { nome: dadosAntigos && dadosAntigos.nome || '' }, pedido: null
      };
    };
    var est = ler(CHAVE_CHAT);
    if (!est || est.v !== 2 || !est.msgs || Date.now() - (est.criado || 0) > VALIDADE) est = novoEstado();
    var salvarChat = function () {
      if (est.msgs.length > MAX_MSGS) est.msgs = est.msgs.slice(-MAX_MSGS);
      gravar(CHAVE_CHAT, est);
    };

    var txt = function (t) { return { de: 'loja', t: 'texto', txt: t }; };
    var op = function (rot, acao, cheio, semEco) { return { rot: rot, acao: acao, cheio: !!cheio, semEco: !!semEco }; };
    var primeiroNome = function () { return (est.dados.nome || '').split(/\s+/)[0] || ''; };
    var notaDe = function (id) {
      var p = porId[id];
      return est.notas[id] && p && p.pergunta ? p.pergunta.rotulo + ': ' + est.notas[id] : '';
    };
    var fotografarItens = function () {
      return idsSacola().map(function (id) {
        var p = porId[id];
        return { id: id, nome: p.nome, preco: p.preco, qtd: sacola[id], nota: notaDe(id), escolha: est.notas[id] || '' };
      });
    };

    /* =====================================================================
       DOM DO WIDGET
       ===================================================================== */
    var cw = criar('div', 'cw');
    cw.innerHTML =
      '<div class="cw-teaser" role="status" aria-live="polite"></div>' +
      '<section class="cw-janela" id="cw-janela" role="dialog" aria-labelledby="cw-titulo" hidden>' +
        '<header class="cw-cab">' +
          '<span class="cw-avatar" aria-hidden="true">C<i></i></span>' +
          '<div class="cw-cab__txt">' +
            '<h2 class="cw-cab__nome" id="cw-titulo"></h2>' +
            '<p class="cw-cab__status">' + ICONE.zap + '<span>Atendimento pelo WhatsApp · <b>online</b></span></p>' +
          '</div>' +
          '<button class="cw-cab__btn" type="button" data-fechar aria-label="Minimizar o chat">' + ICONE.baixo + '</button>' +
        '</header>' +
        '<div class="cw-sacola" hidden>' +
          '<button class="cw-sacola__barra" type="button" aria-expanded="false" aria-controls="cw-sacola-painel">' +
            ICONE.sacola + '<span class="cw-sacola__resumo"></span><span class="cw-sacola__ver">Ver sacola</span>' + ICONE.baixo +
          '</button>' +
          '<div class="cw-sacola__painel" id="cw-sacola-painel" hidden>' +
            '<ul class="cw-sacola__itens"></ul>' +
            '<div class="cw-sacola__pe">' +
              '<button class="cw-link" type="button" data-esvaziar>Esvaziar</button>' +
              '<button class="cw-btn" type="button" data-fechar-pedido>Fechar pedido</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cw-corpo"><div class="cw-msgs" role="log" aria-live="polite" aria-relevant="additions"></div></div>' +
        '<div class="cw-opcoes" role="group" aria-label="Respostas rápidas"></div>' +
        '<form class="cw-campo" novalidate>' +
          '<label class="so-leitor" for="cw-texto">Mensagem</label>' +
          '<input id="cw-texto" type="text" autocomplete="off" enterkeyhint="send" maxlength="280" placeholder="Escreva uma mensagem">' +
          '<button class="cw-enviar" type="submit" aria-label="Enviar mensagem">' + ICONE.enviar + '</button>' +
        '</form>' +
        '<p class="cw-rodape">Prévia · respostas da loja simuladas · chat <b>Siteflux</b></p>' +
      '</section>' +
      '<button class="cw-botao" type="button" aria-expanded="false" aria-controls="cw-janela" aria-label="Abrir o chat de pedidos">' +
        ICONE_CHAT + '<span class="cw-botao__x" aria-hidden="true">' + ICONE.x + '</span>' +
        '<span class="cw-badge" hidden></span>' +
      '</button>';
    document.body.appendChild(cw);

    var $ = function (sel) { return cw.querySelector(sel); };
    var janela = $('.cw-janela');
    var botao = $('.cw-botao');
    var badge = $('.cw-badge');
    var teaser = $('.cw-teaser');
    var corpo = $('.cw-corpo');
    var lista = $('.cw-msgs');
    var opcoesEl = $('.cw-opcoes');
    var form = $('.cw-campo');
    var campo = $('#cw-texto');
    var blocoSacola = $('.cw-sacola');
    var barraSacola = $('.cw-sacola__barra');
    var painelSacola = $('.cw-sacola__painel');
    var itensSacola = $('.cw-sacola__itens');
    $('#cw-titulo').textContent = LOJA;

    /* =====================================================================
       MENSAGENS
       ===================================================================== */
    var linhaItem = function (i) {
      var p = porId[i.id];
      var li = criar('li', 'cw-linha');
      if (p) {
        var img = new Image();
        img.src = miniatura(p);
        img.alt = '';
        img.width = 40;
        img.height = 40;
        img.decoding = 'async';
        li.appendChild(img);
      }
      var meio = criar('span', 'cw-linha__nome');
      meio.appendChild(criar('span', '', i.qtd + '× ' + i.nome));
      if (i.nota) meio.appendChild(criar('small', '', i.nota));
      li.appendChild(meio);
      li.appendChild(criar('span', 'cw-linha__preco', moeda.format(i.preco * i.qtd)));
      return li;
    };

    var cartaoItens = function (titulo, itens, rodape) {
      var c = criar('div', 'cw-cartao');
      var cab = criar('p', 'cw-cartao__titulo');
      escreverTexto(cab, titulo);
      c.appendChild(cab);
      var ul = criar('ul', 'cw-cartao__itens');
      itens.forEach(function (i) { ul.appendChild(linhaItem(i)); });
      c.appendChild(ul);
      var total = itens.reduce(function (s, i) { return s + i.preco * i.qtd; }, 0);
      var t = criar('p', 'cw-cartao__total');
      t.appendChild(criar('span', '', 'Subtotal'));
      t.appendChild(criar('strong', '', moeda.format(total)));
      c.appendChild(t);
      if (rodape) c.appendChild(rodape);
      if (ilustrativo) c.appendChild(criar('p', 'cw-cartao__nota', 'Valores ilustrativos, confirmados no atendimento.'));
      return c;
    };

    var dadosPedido = function (d) {
      var dl = criar('dl', 'cw-cartao__dados');
      var par = function (k, v) {
        if (!v) return;
        dl.appendChild(criar('dt', '', k));
        dl.appendChild(criar('dd', '', v));
      };
      par('Nome', d.nome);
      par('Recebimento', d.receber === 'entrega' ? 'Entrega' : 'Retirada na loja');
      par(d.receber === 'entrega' ? 'Endereço' : 'Onde', d.receber === 'entrega' ? d.endereco : ENDERECO + ', ' + BAIRRO);
      par('Pagamento', d.pagamento);
      return dl;
    };

    var ETAPAS = ['Pedido recebido', 'Itens conferidos', 'Pagamento', 'Retirada'];

    var montar = function (m) {
      if (m.t === 'dia') {
        var dia = criar('div', 'cw-dia');
        dia.appendChild(criar('span', '', 'Hoje'));
        dia.appendChild(criar('small', '', 'Prévia: as respostas da loja são simuladas'));
        return dia;
      }

      var linha = criar('div', 'cw-msg cw-msg--' + m.de);
      var bolha = criar('div', 'cw-bolha');
      linha.appendChild(bolha);

      if (m.t === 'texto') {
        var p = criar('p');
        escreverTexto(p, m.txt);
        bolha.appendChild(p);
      } else if (m.t === 'produto') {
        var prod = porId[m.id];
        if (!prod) return null;
        bolha.classList.add('cw-bolha--produto');
        var img = new Image();
        img.src = miniatura(prod);
        img.alt = '';
        img.width = 56;
        img.height = 56;
        img.decoding = 'async';
        bolha.appendChild(img);
        var info = criar('div', 'cw-produto');
        info.appendChild(criar('small', '', 'Adicionado do site'));
        info.appendChild(criar('strong', '', prod.nome));
        if (m.nota) info.appendChild(criar('span', 'cw-produto__nota', (prod.pergunta ? prod.pergunta.rotulo : 'Cor') + ': ' + m.nota));
        info.appendChild(criar('span', '', (m.qtd > 1 ? m.qtd + ' × ' : '') + moeda.format(prod.preco)));
        bolha.appendChild(info);
      } else if (m.t === 'resumo') {
        bolha.classList.add('cw-bolha--cartao');
        bolha.appendChild(cartaoItens('Sua sacola', m.itens));
      } else if (m.t === 'pedido') {
        bolha.classList.add('cw-bolha--cartao');
        bolha.appendChild(cartaoItens('*Pedido #' + m.n + '*', m.itens, dadosPedido(m.dados)));
      } else if (m.t === 'etapas') {
        bolha.classList.add('cw-bolha--cartao');
        var c = criar('div', 'cw-cartao');
        c.appendChild(criar('p', 'cw-cartao__titulo', 'Acompanhe o pedido #' + m.n));
        var ol = criar('ol', 'cw-etapas');
        ETAPAS.forEach(function (rot, i) {
          if (i === 3 && m.entrega) rot = 'Entrega';
          var li = criar('li', i < m.feitas ? 'is-feita' : i === m.feitas ? 'is-atual' : '', rot);
          ol.appendChild(li);
        });
        c.appendChild(ol);
        bolha.appendChild(c);
      } else if (m.t === 'pix') {
        bolha.classList.add('cw-bolha--cartao');
        var pix = criar('div', 'cw-cartao cw-pix');
        pix.appendChild(criar('p', 'cw-cartao__titulo', 'Pix · ' + moeda.format(m.valor)));
        pix.appendChild(criar('code', '', m.codigo));
        var copiar = criar('button', 'cw-btn cw-btn--linha', 'Copiar código');
        copiar.type = 'button';
        copiar.setAttribute('data-copiar', m.codigo);
        pix.appendChild(copiar);
        pix.appendChild(criar('p', 'cw-cartao__nota', 'Código de exemplo, só para a demonstração.'));
        bolha.appendChild(pix);
      } else if (m.t === 'link') {
        bolha.classList.add('cw-bolha--cartao');
        var lk = criar('div', 'cw-cartao cw-pix');
        lk.appendChild(criar('p', 'cw-cartao__titulo', 'Link de pagamento · ' + m.forma));
        lk.appendChild(criar('p', 'cw-cartao__valor', moeda.format(m.valor)));
        var pagar = criar('button', 'cw-btn', m.pago ? 'Pago ✓' : 'Pagar ' + moeda.format(m.valor));
        pagar.type = 'button';
        pagar.disabled = !!m.pago;
        pagar.setAttribute('data-pagar-link', '');
        lk.appendChild(pagar);
        lk.appendChild(criar('p', 'cw-cartao__nota', 'Pagamento simulado, nada é cobrado.'));
        bolha.appendChild(lk);
      }

      var meta = criar('span', 'cw-hora', hora(m.h));
      if (m.de === 'cliente') meta.insertAdjacentHTML('beforeend', ICONE.lido);
      bolha.appendChild(meta);
      return linha;
    };

    var marcarSequencia = function (no, anterior) {
      if (!no || !anterior) return;
      var a = anterior.classList;
      if (a.contains('cw-msg') && ((a.contains('cw-msg--loja') && no.classList.contains('cw-msg--loja')) ||
          (a.contains('cw-msg--cliente') && no.classList.contains('cw-msg--cliente')))) {
        no.classList.add('cw-msg--seq');
      }
    };

    var aberta = function () { return !janela.hidden && janela.classList.contains('is-aberta'); };

    var rolarFim = function (suave) {
      requestAnimationFrame(function () {
        corpo.scrollTo({ top: corpo.scrollHeight, behavior: suave && comFx ? 'smooth' : 'auto' });
      });
    };

    var publicar = function (m, semAnimar) {
      m.h = m.h || Date.now();
      est.msgs.push(m);
      var no = montar(m);
      if (no) {
        marcarSequencia(no, lista.lastElementChild);
        if (!semAnimar && comFx) no.classList.add('is-nova');
        lista.appendChild(no);
      }
      if (m.de === 'loja' && !aberta()) {
        est.naoLidas = (est.naoLidas || 0) + 1;
        desenharBadge();
      }
      salvarChat();
      rolarFim(true);
      return no;
    };

    var redesenharTudo = function () {
      lista.textContent = '';
      var anterior = null;
      est.msgs.forEach(function (m) {
        var no = montar(m);
        if (!no) return;
        marcarSequencia(no, anterior);
        lista.appendChild(no);
        anterior = no;
      });
      desenharOpcoes();
    };

    /* ---------- Digitando... e fila de falas ---------- */
    var digitando = null;
    var mostrarDigitando = function (sim) {
      if (sim && !digitando) {
        digitando = criar('div', 'cw-msg cw-msg--loja cw-digitando');
        digitando.setAttribute('aria-hidden', 'true');
        digitando.innerHTML = '<div class="cw-bolha"><i></i><i></i><i></i></div>';
        marcarSequencia(digitando, lista.lastElementChild);
        lista.appendChild(digitando);
        rolarFim(true);
      } else if (!sim && digitando) {
        digitando.remove();
        digitando = null;
      }
    };

    var fila = [];
    var falando = false;
    var tempoDe = function (m) {
      if (!comFx) return 60;
      if (!aberta()) return 260;
      var n = m.t === 'texto' ? m.txt.length : 60;
      return Math.min(1500, 420 + n * 13);
    };
    var seguirFila = function () {
      if (!fila.length) { falando = false; mostrarDigitando(false); return; }
      falando = true;
      var item = fila.shift();
      if (item.opcoes) {
        est.opcoes = item.opcoes;
        desenharOpcoes();
        salvarChat();
        seguirFila();
        return;
      }
      if (item.pausa) { setTimeout(seguirFila, comFx ? item.pausa : 0); return; }
      if (item.fazer) { item.fazer(); seguirFila(); return; }
      mostrarDigitando(true);
      setTimeout(function () {
        mostrarDigitando(false);
        publicar(item);
        seguirFila();
      }, tempoDe(item));
    };
    // falar([mensagens], [opções]): a loja "digita" cada mensagem e, no fim, mostra as opções
    var falar = function (msgs, opcoes) {
      est.opcoes = [];
      desenharOpcoes();
      msgs.forEach(function (m) { fila.push(m); });
      fila.push({ opcoes: opcoes || [] });
      if (!falando) seguirFila();
    };

    /* ---------- Respostas rápidas ---------- */
    var desenharOpcoes = function () {
      opcoesEl.textContent = '';
      (est.opcoes || []).forEach(function (o, i) {
        var b = criar('button', 'cw-op' + (o.cheio ? ' cw-op--cheio' : ''), o.rot);
        b.type = 'button';
        b.setAttribute('data-op', i);
        opcoesEl.appendChild(b);
      });
      opcoesEl.hidden = !(est.opcoes && est.opcoes.length);
      ajustarCampo();
    };

    var ajustarCampo = function () {
      var e = est.etapa;
      campo.autocomplete = e === 'nome' ? 'name' : e === 'endereco' ? 'street-address' : 'off';
      campo.placeholder = e === 'nome' ? 'Seu nome' : e === 'endereco' ? 'Rua, número e bairro' :
        e.indexOf('nota:') === 0 ? 'Escreva aqui' : 'Escreva uma mensagem';
    };

    /* =====================================================================
       SACOLA NO CHAT
       ===================================================================== */
    var desenharSacola = function () {
      var ids = idsSacola();
      var n = totalItens();
      blocoSacola.hidden = ids.length === 0;
      if (!ids.length) { painelSacola.hidden = true; barraSacola.setAttribute('aria-expanded', 'false'); }
      $('.cw-sacola__resumo').textContent = plural(n, 'item', 'itens') + ' · ' + moeda.format(subtotal());
      itensSacola.textContent = '';
      ids.forEach(function (id) {
        var p = porId[id];
        var li = criar('li', 'cw-item');
        var img = new Image();
        img.src = miniatura(p);
        img.alt = '';
        img.width = 44;
        img.height = 44;
        img.decoding = 'async';
        li.appendChild(img);
        var nome = criar('span', 'cw-item__nome');
        nome.appendChild(criar('span', '', p.nome));
        var nota = notaDe(id);
        nome.appendChild(criar('small', '', nota || moeda.format(p.preco)));
        li.appendChild(nome);
        var qtd = criar('span', 'cw-qtd');
        var menos = criar('button', '', '−');
        menos.type = 'button';
        menos.setAttribute('data-menos', id);
        menos.setAttribute('aria-label', sacola[id] === 1 ? 'Remover ' + p.nome : 'Diminuir ' + p.nome);
        var saida = criar('output', '', String(sacola[id]));
        saida.setAttribute('aria-label', 'Quantidade de ' + p.nome);
        var mais = criar('button', '', '+');
        mais.type = 'button';
        mais.setAttribute('data-mais', id);
        mais.setAttribute('aria-label', 'Aumentar ' + p.nome);
        qtd.appendChild(menos);
        qtd.appendChild(saida);
        qtd.appendChild(mais);
        li.appendChild(qtd);
        itensSacola.appendChild(li);
      });
      // cabeçalho do site: contador e rótulo do botão da sacola
      if (cfg.contador) {
        cfg.contador.hidden = n === 0;
        cfg.contador.textContent = n > 99 ? '99+' : String(n);
      }
      if (cfg.botaoSacola) {
        cfg.botaoSacola.setAttribute('aria-label', n === 0 ? 'Abrir o chat de pedidos (sacola vazia)' :
          'Abrir o chat de pedidos (' + plural(n, 'item', 'itens') + ' na sacola)');
      }
    };

    var abrirPainelSacola = function (sim) {
      if (!idsSacola().length) sim = false;
      painelSacola.hidden = !sim;
      barraSacola.setAttribute('aria-expanded', sim ? 'true' : 'false');
      blocoSacola.classList.toggle('is-aberta', !!sim);
      $('.cw-sacola__ver').textContent = sim ? 'Fechar' : 'Ver sacola';
    };

    var pulsar = function (el) {
      if (!el || !comFx) return;
      el.classList.remove('is-pulo');
      void el.offsetWidth; // reinicia a animação
      el.classList.add('is-pulo');
    };

    /* =====================================================================
       FLUXO DA COMPRA
       ===================================================================== */
    var ETAPAS_COMPRA = /^(conferir|nota:|nome|receber|endereco|pagamento|revisao)/;
    var emCompra = function () { return ETAPAS_COMPRA.test(est.etapa); };

    var opcoesLivres = function () {
      return idsSacola().length ?
        [op('Fechar pedido', 'fechar', true), op('Ver sacola', 'editar'), op('Continuar escolhendo', 'produtos')] :
        [op('Ver os produtos', 'produtos', true), op('Tirar uma dúvida', 'duvida')];
    };

    var novoNumero = function () { return 'CB-' + (1000 + Math.floor(Math.random() * 9000)); };

    // Decide o próximo passo pelo que ainda falta: conferir, detalhes, nome, recebimento, pagamento.
    var proximaEtapa = function (antes) {
      antes = antes || [];
      var ids = idsSacola();
      if (!ids.length) {
        est.etapa = 'livre';
        est.conferido = false;
        falar(antes.concat([txt('Sua sacola está vazia por enquanto. Toque no *+* dos produtos e eu anoto tudo aqui.')]),
          [op('Ver os produtos', 'produtos', true)]);
        return;
      }
      if (!est.conferido) {
        est.etapa = 'conferir';
        falar(antes.concat([txt('Vamos fechar! Confere comigo os itens:'), { de: 'loja', t: 'resumo', itens: fotografarItens() }]),
          [op('Está tudo certo', 'conferido', true), op('Editar a sacola', 'editar')]);
        return;
      }
      for (var i = 0; i < ids.length; i++) {
        var p = porId[ids[i]];
        if (p.pergunta && !est.notas[p.id]) {
          est.etapa = 'nota:' + p.id;
          falar(antes.concat([txt(p.pergunta.txt)]), p.pergunta.opcoes.map(function (o) { return op(o, 'nota:' + o); }));
          return;
        }
      }
      if (!est.dados.nome) {
        est.etapa = 'nome';
        falar(antes.concat([txt('Para quem é o pedido? Me diz o seu nome.')]), []);
        focarCampo();
        return;
      }
      if (!est.dados.receber) {
        est.etapa = 'receber';
        falar(antes.concat([txt('Como você prefere receber, ' + primeiroNome() + '?')]),
          [op('Retirar na loja', 'receber:retirada'), op('Entrega em Ipatinga', 'receber:entrega')]);
        return;
      }
      if (est.dados.receber === 'entrega' && !est.dados.endereco) {
        est.etapa = 'endereco';
        falar(antes.concat([txt('A entrega é em Ipatinga, com a taxa combinada no atendimento. Qual o endereço? Rua, número e bairro.')]), []);
        focarCampo();
        return;
      }
      if (!est.dados.pagamento) {
        est.etapa = 'pagamento';
        falar(antes.concat([txt('E a forma de pagamento?')]), PAGAMENTOS.map(function (f) { return op(f, 'pagar:' + f); }));
        return;
      }
      est.etapa = 'revisao';
      if (!est.pedido || est.pedido.enviado) est.pedido = { n: novoNumero() };
      falar(antes.concat([
        txt('Prontinho! Esse é o seu pedido:'),
        { de: 'loja', t: 'pedido', n: est.pedido.n, itens: fotografarItens(), dados: copiaDados() }
      ]), [op('Enviar pedido', 'enviar', true), op('Alterar algo', 'alterar')]);
    };

    var copiaDados = function () {
      return { nome: est.dados.nome, receber: est.dados.receber, endereco: est.dados.endereco, pagamento: est.dados.pagamento };
    };

    var textoWhatsApp = function (p) {
      var l = ['Olá! Vim pelo site e quero fazer este pedido:', '*Pedido #' + p.n + '*', ''];
      p.itens.forEach(function (i) {
        l.push('• ' + i.qtd + 'x ' + i.nome + (i.nota ? ' (' + i.nota + ')' : '') + ' — ' + moeda.format(i.preco * i.qtd));
      });
      l.push('');
      l.push('Subtotal: ' + moeda.format(p.total) + (ilustrativo ? ' (valores a confirmar)' : ''));
      if (p.sistema) l.push('Nº no sistema da loja: ' + p.sistema);
      l.push('Nome: ' + p.dados.nome);
      l.push('Recebimento: ' + (p.dados.receber === 'entrega' ? 'Entrega — ' + p.dados.endereco : 'Retirada na loja'));
      l.push('Pagamento: ' + p.dados.pagamento);
      return l.join('\n');
    };
    var linkWhatsApp = function () {
      var p = est.pedido;
      var texto = p && p.enviado ? textoWhatsApp(p) : 'Olá! Vim pelo site e gostaria de ajuda com um pedido.';
      return 'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(texto);
    };

    /* Com a loja ligada ao marketplace (cfg.aoEnviar), o pedido é gravado lá primeiro.
       Se não der (sem conexão, item recusado), segue pelo WhatsApp como sempre. */
    var enviando = false;
    var enviarPedido = function () {
      if (enviando) return;
      var p = est.pedido || { n: novoNumero() };
      p.itens = fotografarItens();
      p.total = subtotal();
      p.dados = copiaDados();
      est.pedido = p;
      if (!cfg.aoEnviar) { despachar(p, null); return; }
      enviando = true;
      falar([txt('Registrando o seu pedido…')], []);
      var feito = false;
      var seguir = function (r, recado) {
        if (feito) return;
        feito = true;
        enviando = false;
        despachar(p, r, recado);
      };
      try {
        cfg.aoEnviar(p).then(function (r) { seguir(r && r.integrado && r.numero ? r : null); },
          function (e) { seguir(null, e && e.codigo === 'pedido' ? e.message : ''); });
      } catch (e) { seguir(null); }
    };

    var despachar = function (p, registro, recado) {
      if (registro) {
        p.sistema = registro.numero;
        if (registro.total > 0) p.total = registro.total;
      }
      p.enviado = true;
      p.pago = false;
      est.pedido = p;
      est.etapa = 'enviado';
      // os itens agora são do pedido: a sacola fica livre para a próxima compra
      sacola = {};
      est.notas = {};
      est.conferido = false;
      salvarSacola();
      desenharSacola();

      var nome = primeiroNome();
      var msgs = [];
      if (recado) msgs.push(txt('Não consegui registrar tudo automaticamente (' + recado + '). A equipe confere com você no atendimento.'));
      msgs = msgs.concat([
        txt(p.sistema ? 'Pedido *#' + p.n + '* registrado na loja (nº ' + p.sistema + ') ✓' : 'Pedido *#' + p.n + '* enviado para o WhatsApp da loja ✓'),
        { pausa: 900 },
        txt('Oi, ' + nome + '! Aqui é a equipe Condessa 💄 Recebemos o seu pedido e já estamos conferindo os itens.'),
        { pausa: 1300 },
        txt('Tudo certo: os itens estão disponíveis ✨')
      ]);
      var forma = p.dados.pagamento;
      if (forma === 'Pix') {
        est.etapa = 'pagando';
        msgs.push(txt('Para concluir, é só pagar com o Pix abaixo:'));
        msgs.push({ de: 'loja', t: 'pix', valor: p.total, codigo: 'PIX-DE-EXEMPLO-CONDESSA-' + p.n });
        falar(msgs, [op('Já paguei', 'paguei', true), op('Continuar no WhatsApp', 'whatsapp', false, true)]);
      } else if (forma === 'Dinheiro') {
        msgs.push(txt('O pagamento em dinheiro é feito na ' + (p.dados.receber === 'entrega' ? 'entrega' : 'retirada') + '. Se precisar de troco, é só avisar.'));
        msgs.push({ fazer: function () { concluir(false); } });
        falar(msgs, []);
      } else {
        est.etapa = 'pagando';
        msgs.push(txt('Mandei o link para pagar no ' + forma.toLowerCase() + ':'));
        msgs.push({ de: 'loja', t: 'link', valor: p.total, forma: forma });
        falar(msgs, [op('Continuar no WhatsApp', 'whatsapp', false, true)]);
      }
    };

    // Depois do pagamento (ou direto, no dinheiro): pedido separado, etapas e despedida.
    var concluir = function (pagou) {
      var p = est.pedido;
      if (!p) return;
      p.pago = !!pagou;
      est.etapa = 'concluido';
      var nome = primeiroNome();
      var msgs = [];
      if (pagou) msgs.push(txt('Pagamento confirmado ✓'));
      msgs.push(p.dados.receber === 'entrega' ?
        txt('Seu pedido está separado e sai para entrega em *' + p.dados.endereco + '*. A gente avisa por aqui quando estiver a caminho.') :
        txt('Seu pedido está separado! É só retirar na *' + ENDERECO + '*, ' + BAIRRO + ', e informar o número *#' + p.n + '* no balcão.'));
      msgs.push({ de: 'loja', t: 'etapas', n: p.n, feitas: pagou ? 3 : 2, entrega: p.dados.receber === 'entrega' });
      msgs.push({ pausa: 600 });
      msgs.push(txt('Obrigada pela compra, ' + nome + '! 💛'));
      falar(msgs, [op('Fazer outro pedido', 'novo', true), op('Continuar no WhatsApp', 'whatsapp', false, true)]);
    };

    /* ---------- Ações das respostas rápidas ---------- */
    var focarCampo = function () {
      if (aberta() && temHover.matches) setTimeout(function () { campo.focus({ preventScroll: true }); }, 60);
    };

    var irParaProdutos = function () {
      setTimeout(function () {
        if (telaCheia.matches) fechar(false);
        if (cfg.aoVerProdutos) cfg.aoVerProdutos();
      }, comFx ? 900 : 0);
    };

    var acoes = {
      produtos: function () {
        if (emCompra()) est.etapa = 'livre';
        falar([txt('Os produtos estão logo ali. É só tocar no *+* que eu anoto aqui 💄')], opcoesLivres());
        irParaProdutos();
      },
      duvida: function () {
        est.etapa = 'livre';
        falar([txt('Claro! Pode escrever a sua dúvida aqui embaixo.')], []);
        focarCampo();
      },
      fechar: function () { proximaEtapa(); },
      editar: function () {
        abrirPainelSacola(true);
        falar([txt('A sacola está aberta aqui em cima: ajuste as quantidades no − e no +.')],
          [op('Fechar pedido', 'fechar', true), op('Continuar escolhendo', 'produtos')]);
      },
      conferido: function () {
        est.conferido = true;
        abrirPainelSacola(false);
        proximaEtapa([txt('Perfeito ✓')]);
      },
      receber: function (v) {
        est.dados.receber = v;
        if (v === 'retirada') {
          delete est.dados.endereco;
          proximaEtapa([txt('Combinado: você retira na *' + ENDERECO + '*, ' + BAIRRO + '.')]);
        } else {
          proximaEtapa();
        }
      },
      pagar: function (v) {
        est.dados.pagamento = v;
        proximaEtapa([txt('Anotado: *' + v + '*.')]);
      },
      nota: function (v) {
        var id = est.etapa.indexOf('nota:') === 0 ? est.etapa.slice(5) : '';
        if (!id) { proximaEtapa(); return; }
        est.notas[id] = v;
        desenharSacola();
        proximaEtapa([txt('Anotado ✓')]);
      },
      enviar: function () {
        if (!idsSacola().length) { proximaEtapa(); return; }
        enviarPedido();
      },
      alterar: function () {
        est.etapa = 'alterar';
        falar([txt('O que você quer mudar?')], [
          op('Itens', 'mudar:itens'), op('Nome', 'mudar:nome'),
          op('Recebimento', 'mudar:receber'), op('Pagamento', 'mudar:pagamento')
        ]);
      },
      mudar: function (v) {
        if (v === 'itens') {
          est.etapa = 'livre';
          abrirPainelSacola(true);
          falar([txt('Ajuste as quantidades na sacola aqui em cima. Quando terminar, é só revisar.')],
            [op('Revisar pedido', 'fechar', true)]);
          return;
        }
        if (v === 'nome') est.dados.nome = '';
        if (v === 'receber') { delete est.dados.receber; delete est.dados.endereco; }
        if (v === 'pagamento') delete est.dados.pagamento;
        proximaEtapa();
      },
      paguei: function () {
        if (!est.pedido) return;
        concluir(true);
      },
      whatsapp: function () {
        window.open(linkWhatsApp(), '_blank', 'noopener');
      },
      mapa: function () { window.open(MAPA, '_blank', 'noopener'); },
      studio: function () { window.location.href = 'studio.html'; },
      novo: function () {
        est.pedido = null;
        est.notas = {};
        est.conferido = false;
        delete est.dados.receber;
        delete est.dados.endereco;
        delete est.dados.pagamento;
        est.etapa = 'livre';
        falar([txt('Vamos lá! Toque no *+* dos produtos e eu anoto aqui.')], [op('Ver os produtos', 'produtos', true)]);
        irParaProdutos();
      }
    };

    var agir = function (o) {
      // atalhos que só abrem algo (WhatsApp, mapa) mantêm as opções da conversa
      if (!o.semEco) {
        est.opcoes = [];
        desenharOpcoes();
        publicar({ de: 'cliente', t: 'texto', txt: o.rot });
      }
      var partes = String(o.acao).split(':');
      var fn = acoes[partes[0]];
      if (fn) fn(partes.slice(1).join(':'));
      salvarChat();
    };

    /* ---------- Texto livre ---------- */
    var responderLivre = function (t) {
      var s = semAcento(t);
      var r;
      var extra = [];
      if (/\b(oi|ola|bom dia|boa tarde|boa noite|e ai|opa)\b/.test(s)) {
        r = 'Oi' + (primeiroNome() ? ', ' + primeiroNome() : '') + '! 💛 Posso ajudar a montar o seu pedido: toque no *+* dos produtos ou me pergunte o que quiser.';
      } else if (/obrigad|valeu|brigad/.test(s)) {
        r = 'Imagina! Qualquer coisa, estou por aqui 💛';
      } else if (/endereco|onde fica|localiza|loja fisica|como chego/.test(s)) {
        r = 'A loja fica na *' + ENDERECO + '*, ' + BAIRRO + '. Por lá dá para testar as cores e sentir os perfumes.';
        extra.push(op('Abrir no mapa', 'mapa', false, true));
      } else if (/entreg|frete|taxa|envio|enviam|motoboy/.test(s)) {
        r = 'Fazemos entrega em Ipatinga, com a taxa combinada no atendimento. Também dá para retirar na loja.';
      } else if (/pix|cartao|credito|debito|dinheiro|pagamento|pagar|parcel/.test(s)) {
        r = 'Você pode pagar com ' + PAGAMENTOS.slice(0, -1).join(', ').toLowerCase().replace('pix', 'Pix') + ' ou ' + PAGAMENTOS[PAGAMENTOS.length - 1].toLowerCase() + '. A escolha é na hora de fechar o pedido.';
      } else if (/perfume|arabe|referencia|fragrancia|cheiro/.test(s)) {
        r = 'Nos perfumes árabes, as queridinhas para começar são A017, A002 e A024. Masculinos: A032, 005 e 443.';
      } else if (/preco|valor|quanto|desconto|promo/.test(s)) {
        r = ilustrativo ? 'Os valores do site são ilustrativos: a equipe confirma o preço final no atendimento.' :
          'Os valores estão no site e a equipe confirma no atendimento.';
      } else if (/studio|agend|sobrancelha|cabelo|unha|nail|cilio|labio|curso|procedimento/.test(s)) {
        r = 'Os procedimentos são no *Studio Condessa*, na Rua Jonas, 135. Dá para marcar o horário direto pela página do Studio, na nossa agenda online, ou pelo WhatsApp do Studio.';
        extra.push(op('Ir para o Studio', 'studio', false, true));
      } else if (/horario|abre|fecha|funciona|sabado|domingo/.test(s)) {
        r = 'A equipe confirma os horários pelo WhatsApp. Se quiser, já deixo o seu pedido pronto para retirar.';
      } else {
        r = 'Anotei a sua mensagem! No atendimento de verdade ela chega no WhatsApp da loja e a equipe responde aqui mesmo.';
      }
      return { msgs: [txt(r)], opcoes: extra };
    };

    var achar = function (s, mapa) {
      for (var i = 0; i < mapa.length; i++) if (mapa[i][0].test(s)) return mapa[i][1];
      return null;
    };

    var aoEscrever = function (texto) {
      var t = texto.trim();
      if (!t) return;
      est.opcoes = [];
      desenharOpcoes();
      publicar({ de: 'cliente', t: 'texto', txt: t });
      var s = semAcento(t);
      var e = est.etapa;

      if (e === 'nome') {
        if (t.length < 2 || /\d/.test(t)) { falar([txt('Pode me dizer o seu nome?')], []); return; }
        est.dados.nome = t.replace(/\s+/g, ' ').replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).slice(0, 60);
        proximaEtapa([txt('Prazer, *' + primeiroNome() + '*! ✨')]);
        return;
      }
      if (e === 'endereco') {
        if (t.length < 6) { falar([txt('Me passa a rua, o número e o bairro, por favor.')], []); return; }
        est.dados.endereco = t.slice(0, 140);
        proximaEtapa([txt('Endereço anotado 📍')]);
        return;
      }
      if (e.indexOf('nota:') === 0) { acoes.nota(t.slice(0, 60)); return; }
      if (e === 'receber') {
        var r = achar(s, [[/retir|loja|buscar|pegar|busco|pego/, 'retirada'], [/entreg|casa|enviar|envia|manda/, 'entrega']]);
        if (r) { acoes.receber(r); return; }
      }
      if (e === 'pagamento') {
        var f = achar(s, [[/pix/, 'Pix'], [/credito/, 'Cartão de crédito'], [/debito/, 'Cartão de débito'], [/dinheiro|especie/, 'Dinheiro'], [/cartao/, 'Cartão de crédito']]);
        if (f) { acoes.pagar(f); return; }
      }
      if (e === 'conferir' && /^(sim|certo|ok|isso|pode|esta|ta|tudo certo|confirm)/.test(s)) { acoes.conferido(); return; }
      if (e === 'revisao' && /^(sim|pode|envia|enviar|confirm|ok|manda)/.test(s)) { acoes.enviar(); return; }
      if (e === 'pagando' && /pague|pago|feito|pronto/.test(s)) { acoes.paguei(); return; }
      if (/fechar|finalizar|comprar|quero pedir|fazer o pedido/.test(s) && idsSacola().length && !emCompra()) { proximaEtapa(); return; }

      var resp = responderLivre(t);
      if (emCompra()) {
        // responde e volta para a pergunta que estava pendente
        proximaEtapa(resp.msgs);
        return;
      }
      falar(resp.msgs, resp.opcoes.concat(e === 'pagando' ? [op('Já paguei', 'paguei', true)] : opcoesLivres()));
    };

    /* =====================================================================
       PRODUTO VINDO DO SITE
       ===================================================================== */
    var noUltimoProduto = null;
    var adicionadosDesdeResposta = [];
    var tempoResposta;

    var voar = function (origem) {
      if (!comFx || !origem || !origem.getBoundingClientRect || !Element.prototype.animate) return;
      var r = origem.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
      var alvoEl = aberta() ? (blocoSacola.hidden ? janela : barraSacola) : botao;
      var a = alvoEl.getBoundingClientRect();
      var c = new Image();
      c.src = origem.currentSrc || origem.src;
      c.alt = '';
      c.className = 'cw-voo';
      c.style.left = r.left + 'px';
      c.style.top = r.top + 'px';
      c.style.width = r.width + 'px';
      c.style.height = r.height + 'px';
      document.body.appendChild(c);
      var dx = a.left + a.width / 2 - (r.left + r.width / 2);
      var dy = a.top + a.height / 2 - (r.top + r.height / 2);
      var esc = Math.max(0.08, 46 / r.width);
      var anim = c.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1, borderRadius: '18px' },
        { transform: 'translate(' + (dx * 0.42).toFixed(1) + 'px,' + (dy * 0.42 - 70).toFixed(1) + 'px) scale(' + (esc + (1 - esc) * 0.4).toFixed(3) + ')', opacity: 1, offset: 0.45 },
        { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + esc.toFixed(3) + ')', opacity: 0.35, borderRadius: '50%' }
      ], { duration: 720, easing: 'cubic-bezier(0.55, 0, 0.25, 1)' });
      anim.onfinish = function () { c.remove(); pulsar(aberta() ? barraSacola : botao); };
    };

    var tempoTeaser;
    var mostrarTeaser = function (p) {
      if (aberta()) return;
      teaser.textContent = '';
      var b = criar('button', 'cw-teaser__card');
      b.type = 'button';
      var img = new Image();
      img.src = miniatura(p);
      img.alt = '';
      img.width = 48;
      img.height = 48;
      b.appendChild(img);
      var t = criar('span', 'cw-teaser__txt');
      t.appendChild(criar('small', '', 'Foi para o seu pedido no chat'));
      t.appendChild(criar('strong', '', p.nome));
      t.appendChild(criar('span', 'cw-teaser__ver', 'Ver no chat'));
      b.appendChild(t);
      teaser.appendChild(b);
      teaser.classList.add('is-visivel');
      clearTimeout(tempoTeaser);
      tempoTeaser = setTimeout(esconderTeaser, 3800);
    };
    var esconderTeaser = function () {
      clearTimeout(tempoTeaser);
      teaser.classList.remove('is-visivel');
    };
    teaser.addEventListener('click', function () { esconderTeaser(); abrir(); });
    teaser.addEventListener('pointerenter', function () { clearTimeout(tempoTeaser); });
    teaser.addEventListener('pointerleave', function () { tempoTeaser = setTimeout(esconderTeaser, 1800); });

    var responderAdicoes = function () {
      var novos = adicionadosDesdeResposta;
      adicionadosDesdeResposta = [];
      if (!novos.length) return;
      if (emCompra() || est.etapa === 'alterar') { proximaEtapa([txt('Incluí no seu pedido ✓')]); return; }
      if (est.etapa === 'enviado' || est.etapa === 'pagando' || est.etapa === 'concluido') {
        est.pedido = null;
        delete est.dados.receber;
        delete est.dados.endereco;
        delete est.dados.pagamento;
      }
      est.etapa = 'livre';
      var p = porId[novos[novos.length - 1]];
      var unicos = novos.filter(function (id, i) { return novos.indexOf(id) === i; });
      var fala = unicos.length > 1 ? 'Anotei os ' + unicos.length + ' produtos ✓' :
        (p.fala || FALAS[Math.floor(Math.random() * FALAS.length)]);
      var n = totalItens();
      falar([txt(fala + '\nSua sacola: *' + plural(n, 'item', 'itens') + ' · ' + moeda.format(subtotal()) + '*.')], opcoesLivres());
    };

    // nota: a cor ou o tom escolhido na página do produto (vira a anotação do item)
    var adicionar = function (id, origem, nota) {
      var p = porId[id];
      if (!p) return;
      if ((sacola[id] || 0) >= limite(id)) {
        // estoque no limite: avisa na conversa em vez de somar
        abrir();
        falar([txt(limite(id) === 0 ? 'O produto *' + p.nome + '* está esgotado no momento. Quer ver outra opção?' :
          'Temos só ' + limite(id) + (limite(id) === 1 ? ' unidade' : ' unidades') + ' de *' + p.nome + '* no momento, e já ' + (limite(id) === 1 ? 'está' : 'estão') + ' no seu pedido.')], opcoesLivres());
        return;
      }
      sacola[id] = Math.min((sacola[id] || 0) + 1, 99);
      if (nota) {
        var antes = est.notas[id] ? est.notas[id].split(', ') : [];
        if (antes.indexOf(nota) < 0) antes.push(nota);
        est.notas[id] = antes.join(', ');
      }
      salvarSacola();
      desenharSacola();
      pulsar(cfg.contador);
      if (!est.msgs.length) boasVindas(true);

      var ultima = est.msgs[est.msgs.length - 1];
      if (ultima && ultima.t === 'produto' && ultima.id === id && (ultima.nota || '') === (nota || '') && noUltimoProduto && noUltimoProduto === lista.lastElementChild) {
        ultima.qtd = (ultima.qtd || 1) + 1;
        var novo = montar(ultima);
        if (noUltimoProduto.classList.contains('cw-msg--seq')) novo.classList.add('cw-msg--seq');
        lista.replaceChild(novo, noUltimoProduto);
        noUltimoProduto = novo;
        salvarChat();
      } else {
        noUltimoProduto = publicar(nota ? { de: 'cliente', t: 'produto', id: id, qtd: 1, nota: nota } : { de: 'cliente', t: 'produto', id: id, qtd: 1 });
      }

      voar(origem);
      mostrarTeaser(p);
      adicionadosDesdeResposta.push(id);
      clearTimeout(tempoResposta);
      tempoResposta = setTimeout(responderAdicoes, 900);
    };

    /* =====================================================================
       ABRIR, FECHAR, BOAS-VINDAS
       ===================================================================== */
    var boasVindas = function (direto) {
      publicar({ de: 'sistema', t: 'dia' }, true);
      var msgs = [
        txt('Oi! Aqui é o atendimento do *' + LOJA + '* 💄'),
        txt('Toque no *+* dos produtos e eles aparecem aqui. Quando quiser, eu fecho o pedido com você e ele segue direto para o nosso WhatsApp.')
      ];
      if (direto) {
        msgs.forEach(function (m) { publicar(m, true); });
        return;
      }
      falar(msgs, opcoesLivres());
    };

    var desenharBadge = function () {
      var n = est.naoLidas || 0;
      badge.hidden = n === 0 || aberta();
      badge.textContent = n > 9 ? '9+' : String(n);
      botao.setAttribute('aria-label', n ? 'Abrir o chat de pedidos (' + plural(n, 'mensagem nova', 'mensagens novas') + ')' : 'Abrir o chat de pedidos');
    };

    var focoAntes = null;
    var abrir = function (comSacola) {
      esconderTeaser();
      if (!aberta()) {
        focoAntes = document.activeElement;
        janela.hidden = false;
        botao.setAttribute('aria-expanded', 'true');
        botao.setAttribute('aria-label', 'Fechar o chat de pedidos');
        cw.classList.add('is-aberto');
        if (telaCheia.matches) raiz.classList.add('cw-trava');
        requestAnimationFrame(function () { janela.classList.add('is-aberta'); });
        est.naoLidas = 0;
        badge.hidden = true;
        salvarChat();
        rolarFim(false);
        if (temHover.matches) setTimeout(function () { campo.focus({ preventScroll: true }); }, 80);
        else janela.focus({ preventScroll: true });
      }
      if (!est.msgs.length) boasVindas(false);
      if (comSacola && idsSacola().length) abrirPainelSacola(true);
    };

    var fechar = function (devolverFoco) {
      if (janela.hidden) return;
      janela.classList.remove('is-aberta');
      cw.classList.remove('is-aberto');
      botao.setAttribute('aria-expanded', 'false');
      raiz.classList.remove('cw-trava');
      desenharBadge();
      setTimeout(function () { if (!janela.classList.contains('is-aberta')) janela.hidden = true; }, comFx ? 320 : 0);
      if (devolverFoco !== false) {
        var alvo = focoAntes && document.contains(focoAntes) && focoAntes !== document.body ? focoAntes : botao;
        if (alvo.focus) alvo.focus({ preventScroll: true });
      }
    };

    /* ---------- Eventos ---------- */
    janela.tabIndex = -1;
    botao.addEventListener('click', function () { if (aberta()) fechar(); else abrir(); });
    $('[data-fechar]').addEventListener('click', function () { fechar(); });
    if (cfg.botaoSacola) cfg.botaoSacola.addEventListener('click', function () { abrir(true); });

    barraSacola.addEventListener('click', function () { abrirPainelSacola(painelSacola.hidden); });
    itensSacola.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      var id = b.getAttribute('data-mais') || b.getAttribute('data-menos');
      if (!id || !sacola[id]) return;
      var q = sacola[id] + (b.hasAttribute('data-mais') ? 1 : -1);
      if (q <= 0) { delete sacola[id]; delete est.notas[id]; } else { sacola[id] = Math.min(q, limite(id)); }
      salvarSacola();
      desenharSacola();
      if (idsSacola().length) abrirPainelSacola(true);
      depoisDeEditar();
    });
    $('[data-esvaziar]').addEventListener('click', function () {
      sacola = {};
      est.notas = {};
      salvarSacola();
      desenharSacola();
      depoisDeEditar();
    });
    $('[data-fechar-pedido]').addEventListener('click', function () {
      abrirPainelSacola(false);
      agir(op('Fechar pedido', 'fechar'));
    });

    // Mudou a sacola no meio da compra: o resumo é refeito ou a compra volta ao começo.
    var tempoEdicao;
    var depoisDeEditar = function () {
      clearTimeout(tempoEdicao);
      tempoEdicao = setTimeout(function () {
        if (!idsSacola().length && (emCompra() || est.etapa === 'alterar')) {
          est.etapa = 'livre';
          est.conferido = false;
          falar([txt('Sua sacola ficou vazia. Quando quiser, é só tocar no *+* dos produtos.')], [op('Ver os produtos', 'produtos', true)]);
        } else if (est.etapa === 'revisao') {
          proximaEtapa([txt('Atualizei o pedido ✓')]);
        }
        salvarChat();
      }, 1100);
    };

    opcoesEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-op]');
      if (!b) return;
      var o = (est.opcoes || [])[+b.getAttribute('data-op')];
      if (o) agir(o);
    });

    lista.addEventListener('click', function (ev) {
      var copiar = ev.target.closest('[data-copiar]');
      if (copiar) {
        var cod = copiar.getAttribute('data-copiar');
        var ok = function () { copiar.textContent = 'Código copiado ✓'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cod).then(ok, ok);
        else ok();
        return;
      }
      var pagar = ev.target.closest('[data-pagar-link]');
      if (pagar && !pagar.disabled && est.etapa === 'pagando') {
        pagar.disabled = true;
        pagar.textContent = 'Pago ✓';
        for (var i = est.msgs.length - 1; i >= 0; i--) { if (est.msgs[i].t === 'link') { est.msgs[i].pago = true; break; } }
        est.opcoes = [];
        desenharOpcoes();
        concluir(true);
      }
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = campo.value;
      campo.value = '';
      aoEscrever(v);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && aberta() && cw.contains(document.activeElement)) fechar();
    });

    // Como no widget da Siteflux, o botão muda de cor com o fundo atrás dele: sobre o rodapé
    // e os blocos café ele fica creme (senão sumiria). Mede no máximo uma vez por quadro.
    var temaAtual = '';
    var quadroTema = 0;
    var medirTema = function () {
      quadroTema = 0;
      if (!document.elementsFromPoint) return;
      var r = botao.getBoundingClientRect();
      var els = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      var t = '';
      for (var i = 0; i < els.length; i++) {
        if (cw.contains(els[i]) || els[i].classList.contains('cw-voo')) continue;
        if (els[i].closest('.rodape, .info--studio')) t = 'escuro';
        break;
      }
      if (t === temaAtual) return;
      temaAtual = t;
      if (t) cw.setAttribute('data-tema', t);
      else cw.removeAttribute('data-tema');
    };
    var pedirTema = function () { if (!quadroTema) quadroTema = requestAnimationFrame(medirTema); };
    window.addEventListener('scroll', pedirTema, { passive: true });
    window.addEventListener('resize', pedirTema);

    telaCheia.addEventListener('change', function () {
      raiz.classList.toggle('cw-trava', aberta() && telaCheia.matches);
    });

    // Voltar pelo histórico (bfcache) com o chat aberto em tela cheia não pode deixar a página travada.
    window.addEventListener('pageshow', function () {
      raiz.classList.toggle('cw-trava', aberta() && telaCheia.matches);
    });

    /* ---------- Início ---------- */
    // Retomada: a conversa anterior volta; quem estava no meio de uma resposta da loja recebe as opções de novo.
    if (est.etapa === 'pagando' && !(est.opcoes || []).length) {
      est.opcoes = [op('Já paguei', 'paguei', true), op('Continuar no WhatsApp', 'whatsapp', false, true)];
    }
    redesenharTudo();
    desenharSacola();
    desenharBadge();
    pedirTema();
    noUltimoProduto = null;

    return {
      adicionar: adicionar,
      abrir: abrir,
      fechar: fechar
    };
  };
})();
