/* Gerência da loja ligada ao marketplace (Bling, pelo concentrador do OdinChat).
   Só entra em cena quando o servidor tem 'marketplace' em config.php: aí os produtos
   deixam de ser cadastrados à mão e passam a vir do Bling.

   Abas:  Produtos    preço na origem, fotos (enviar, por link, capa, remover), listas da origem
          Pedidos     o que foi gerado pelo site e pelo atendimento; reenviar os que falharam
          Integração  sincronização, configurações da conexão, tabelas de preço, opcionais

   Toda chamada passa por api/loja.php, que confere a senha da gerente e só então fala
   com o concentrador (as rotas liberadas estão em api/mercado.php). */
(function () {
  'use strict';

  var Cat = window.CondessaCatalogo;
  var G = window.CondessaGerente;
  if (!Cat || !G) return;
  var $ = G.$;
  var criar = G.criar;
  var moeda = G.moeda;

  var estado = {
    pronto: false,
    produtos: [],     // produtos já no formato da loja (com .mkt = id no marketplace)
    pontos: [],
    categorias: [],   // como vêm do concentrador
    conexao: null,
    tabelas: [],
    grupos: [],
    busca: ''
  };

  var num = function (v) { return (Number(v) || 0).toLocaleString('pt-BR'); };
  var dataHora = function (v) {
    var d = v ? new Date(v) : null;
    return d && !isNaN(d) ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  };
  var id = function (v) { return encodeURIComponent(String(v)); };

  // Erro de uma chamada: sessão vencida volta para o login; o resto vira aviso.
  var falhou = function (e) {
    if (e && e.codigo === 'sessao') { G.mostrarEntrada('Sua sessão terminou. Entre de novo para continuar.'); return; }
    G.avisar((e && e.message) || 'Não foi possível concluir agora.', true);
  };
  var ocupar = function (botao, promessa) {
    if (botao) botao.disabled = true;
    var soltar = function () { if (botao) botao.disabled = false; };
    return promessa.then(function (v) { soltar(); return v; }, function (e) { soltar(); throw e; });
  };

  var campo = function (rotulo, controle, dica) {
    var l = criar('label', 'g-campo');
    l.appendChild(criar('span', '', rotulo));
    l.appendChild(controle);
    if (dica) l.appendChild(criar('small', 'g-fraco', dica));
    return l;
  };
  var entrada = function (tipo, valor, extras) {
    var i = criar('input');
    i.type = tipo;
    if (valor != null) i.value = valor;
    for (var k in (extras || {})) i.setAttribute(k, extras[k]);
    return i;
  };
  var marcar = function (rotulo, marcado, dica) {
    var l = criar('label', 'g-marcar');
    var i = entrada('checkbox');
    i.checked = !!marcado;
    l.appendChild(i);
    var t = criar('span');
    t.appendChild(criar('b', '', rotulo));
    if (dica) t.appendChild(criar('small', '', dica));
    l.appendChild(t);
    l.caixa = i;
    return l;
  };
  var escolher = function (opcoes, valor) {
    var s = criar('select');
    opcoes.forEach(function (o) {
      var op = criar('option', '', o[1]);
      op.value = o[0];
      s.appendChild(op);
    });
    s.value = valor == null ? '' : String(valor);
    return s;
  };
  var botao = function (texto, classe) {
    var b = criar('button', classe || 'botao botao--linha', texto);
    b.type = 'button';
    return b;
  };
  var etiqueta = function (texto, tipo) { return criar('span', 'g-etq' + (tipo ? ' g-etq--' + tipo : ''), texto); };
  var cartao = function (sobre, titulo) {
    var c = criar('section', 'g-cartao g-bloco');
    var cab = criar('div');
    if (sobre) cab.appendChild(criar('p', 'sobre', sobre));
    cab.appendChild(criar('h2', 'g-cartao__titulo', titulo));
    c.appendChild(cab);
    return c;
  };

  /* =====================================================================
     PRODUTOS
     ===================================================================== */

  var carregarProdutos = function () {
    return Cat.mktProdutos().then(function (j) {
      estado.categorias = j.categorias || [];
      var m = Cat.daVitrine({ categorias: estado.categorias, produtos: j.produtos || [] });
      estado.pontos = m.pontos;
      estado.produtos = m.produtos;
      desenharProdutos();
    });
  };

  var situacao = function (p) {
    var partes = [moeda.format(p.precoOrigem)];
    if (p.tabela && p.preco !== p.precoOrigem) partes.push('na loja ' + moeda.format(p.preco) + ' (' + p.tabela + ')');
    partes.push(p.estoque === 0 ? 'sem estoque' : typeof p.estoque === 'number' ? num(p.estoque) + ' un' : 'estoque livre');
    if (!p.img) partes.push('sem foto');
    if (p.codigo) partes.push(p.codigo);
    return partes.join(' · ');
  };

  var desenharProdutos = function () {
    var caixa = $('m-produtos');
    caixa.textContent = '';
    var q = G.semAcento(estado.busca.trim());
    var mostrados = 0;
    estado.pontos.forEach(function (pt) {
      var doPonto = estado.produtos.filter(function (p) {
        return p.ponto === pt.id && (!q || G.semAcento(p.nome + ' ' + p.codigo + ' ' + p.marca).indexOf(q) >= 0);
      });
      if (!doPonto.length) return;
      var c = criar('section', 'g-cartao g-bloco');
      c.appendChild(criar('h2', 'g-cartao__titulo', pt.nome));
      pt.topicos.forEach(function (tp) {
        var lista = doPonto.filter(function (p) { return p.topico === tp.id; });
        if (!lista.length) return;
        if (pt.topicos.length > 1) c.appendChild(criar('h3', 'g-bloco__sub', tp.nome + ' · ' + lista.length));
        var ul = criar('ul', 'g-lista-mini');
        lista.forEach(function (p) {
          mostrados++;
          var li = criar('li', 'g-mini' + (p.estoque === 0 ? ' is-esgotado' : ''));
          var img = new Image();
          img.src = Cat.foto(p, true);
          img.alt = '';
          img.width = 40;
          img.height = 40;
          img.loading = 'lazy';
          li.appendChild(img);
          var txt = criar('span', 'g-mini__txt');
          txt.appendChild(criar('b', '', p.nome));
          txt.appendChild(criar('span', 'g-mini__situacao', situacao(p)));
          li.appendChild(txt);
          var acoes = criar('span', 'g-mini__acoes');
          acoes.appendChild(G.botaoIcone('editar', 'Preço e fotos de ' + p.nome, { mproduto: p.id }));
          li.appendChild(acoes);
          ul.appendChild(li);
        });
        c.appendChild(ul);
      });
      caixa.appendChild(c);
    });
    var semFoto = estado.produtos.filter(function (p) { return !p.img; }).length;
    var zerados = estado.produtos.filter(function (p) { return p.estoque === 0; }).length;
    $('m-resumo').textContent = estado.produtos.length ?
      num(estado.produtos.length) + ' produtos · ' + num(zerados) + ' sem estoque · ' + num(semFoto) + ' sem foto' : '';
    $('m-vazio').hidden = mostrados > 0;
    $('m-vazio').textContent = estado.produtos.length ? 'Nenhum produto com esse nome.' :
      'Ainda não há produtos. Rode uma sincronização na aba Integração para trazer o catálogo do Bling.';
  };

  /* ---------- Ficha do produto: preço e fotos ---------- */
  var atual = null;

  var desenharFotos = function () {
    var caixa = $('mp-fotos');
    caixa.textContent = '';
    var fotos = atual.fotos || [];
    if (!fotos.length) { caixa.appendChild(criar('p', 'g-fraco', 'Este produto ainda não tem foto.')); return; }
    fotos.forEach(function (url, i) {
      var f = criar('figure', 'g-foto-m' + (i === 0 ? ' is-capa' : ''));
      var img = new Image();
      img.src = url;
      img.alt = 'Foto ' + (i + 1) + ' de ' + atual.nome;
      img.loading = 'lazy';
      f.appendChild(img);
      var pe = criar('figcaption');
      if (i === 0) pe.appendChild(etiqueta('capa', 'ok'));
      else {
        var capa = botao('Tornar capa', 'link-seta');
        capa.setAttribute('data-capa', i);
        pe.appendChild(capa);
      }
      var tirar = G.botaoIcone('lixo', 'Remover a foto ' + (i + 1), { tirar: i }, 'g-acao--perigo');
      pe.appendChild(tirar);
      f.appendChild(pe);
      caixa.appendChild(f);
    });
  };

  var abrirProduto = function (idLoja, origem) {
    atual = estado.produtos.filter(function (p) { return p.id === idLoja; })[0];
    if (!atual) return;
    $('mp-titulo').textContent = atual.nome;
    $('mp-sub').textContent = [atual.codigo, atual.marca, typeof atual.estoque === 'number' ? num(atual.estoque) + ' em estoque' : ''].filter(Boolean).join(' · ');
    $('mp-preco').value = G.precoTexto(atual.precoOrigem);
    $('mp-preco-nota').textContent = atual.tabela && atual.preco !== atual.precoOrigem ?
      'Na loja ele aparece por ' + moeda.format(atual.preco) + ', pela tabela "' + atual.tabela + '".' :
      'É o preço de cadastro no Bling. Para preço diferente só no site, use uma tabela de preço.';
    $('mp-url').value = '';
    $('mp-arquivo').value = '';
    $('mp-listas').textContent = '';
    $('mp-erro').hidden = true;
    desenharFotos();
    G.abrirDe($('dlg-mproduto'), origem);
  };

  var erroFicha = function (e) {
    if (e && e.codigo === 'sessao') { falhou(e); return; }
    $('mp-erro').textContent = (e && e.message) || 'Não foi possível concluir agora.';
    $('mp-erro').hidden = false;
  };
  var fotosNovas = function (r, recado) {
    if (r && Array.isArray(r.images)) atual.fotos = r.images;
    atual.img = (atual.fotos || [])[0] || '';
    $('mp-erro').hidden = true;
    desenharFotos();
    desenharProdutos();
    G.avisar(recado);
  };
  var definirFotos = function (lista, recado, quem) {
    return ocupar(quem, Cat.mkt('PUT', 'c/products/' + id(atual.mkt) + '/images', { images: lista }))
      .then(function (r) { if (!r || !Array.isArray(r.images)) atual.fotos = lista; fotosNovas(r, recado); }, erroFicha);
  };

  var ligarFicha = function () {
    $('m-produtos').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-mproduto]');
      if (b) abrirProduto(b.getAttribute('data-mproduto'), b);
    });
    $('m-busca').addEventListener('input', function () { estado.busca = this.value; desenharProdutos(); });

    $('mp-fotos').addEventListener('click', function (ev) {
      var capa = ev.target.closest('[data-capa]');
      var tirar = ev.target.closest('[data-tirar]');
      var fotos = (atual.fotos || []).slice();
      if (capa) {
        var escolhida = fotos.splice(Number(capa.getAttribute('data-capa')), 1)[0];
        definirFotos([escolhida].concat(fotos), 'Capa trocada', capa);
      } else if (tirar) {
        G.confirmar('Remover esta foto?', 'Ela sai do produto no Bling e da loja.', 'Remover').then(function (sim) {
          if (!sim) return;
          fotos.splice(Number(tirar.getAttribute('data-tirar')), 1);
          definirFotos(fotos, 'Foto removida', null);
        });
      }
    });

    $('mp-arquivo').addEventListener('change', function () {
      var arquivos = Array.prototype.slice.call(this.files || [], 0, 6);
      var entradaArq = this;
      if (!arquivos.length) return;
      $('mp-enviando').hidden = false;
      Promise.all(arquivos.map(function (a) { return G.reduzir(a); }))
        .then(function (dados) { return Cat.mktFotos(atual.mkt, dados, false); })
        .then(function (r) { fotosNovas(r, arquivos.length === 1 ? 'Foto enviada' : arquivos.length + ' fotos enviadas'); }, erroFicha)
        .then(function () { $('mp-enviando').hidden = true; entradaArq.value = ''; });
    });

    $('mp-por-url').addEventListener('click', function () {
      var url = $('mp-url').value.trim();
      if (!/^https?:\/\/\S+$/.test(url)) { erroFicha(new Error('Cole o endereço completo da imagem, começando com https://')); return; }
      ocupar(this, Cat.mkt('POST', 'c/products/' + id(atual.mkt) + '/images-url', { urls: [url], substituir: false }))
        .then(function (r) { $('mp-url').value = ''; fotosNovas(r, 'Foto importada'); }, erroFicha);
    });

    $('form-mproduto').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var preco = G.precoDe($('mp-preco').value);
      if (!(preco > 0)) { erroFicha(new Error('Informe o preço, por exemplo 39,90.')); $('mp-preco').focus(); return; }
      if (preco === atual.precoOrigem) { G.fecharPara($('dlg-mproduto')); return; }
      ocupar(ev.target.querySelector('button[type="submit"]'), Cat.mkt('PUT', 'c/products/' + id(atual.mkt) + '/price', { price: preco }))
        .then(function () {
          G.fecharPara($('dlg-mproduto'));
          G.avisar('Preço alterado no Bling');
          return carregarProdutos();
        }).catch(erroFicha);
    });

    // Em quais listas de preço do Bling o produto está, e por quanto (consulta ao vivo)
    $('mp-ver-listas').addEventListener('click', function () {
      var caixa = $('mp-listas');
      ocupar(this, Cat.mkt('POST', 'c/price-tables/lookup', { produtoIds: [atual.mkt] })).then(function (r) {
        caixa.textContent = '';
        var linhas = [];
        (Array.isArray(r) ? r : (r && (r.items || r.products)) || []).forEach(function (x) {
          (x.tables || x.lists || x.prices || x.listas || []).forEach(function (t) {
            linhas.push((t.name || t.tableName || t.listName || t.nome || 'Lista') + ': ' + moeda.format(t.price != null ? t.price : t.preco));
          });
        });
        if (!linhas.length) { caixa.appendChild(criar('p', 'g-fraco', 'Não está em nenhuma lista de preços do Bling: vale o preço de cadastro.')); return; }
        var ul = criar('ul', 'g-lista-simples');
        linhas.forEach(function (l) { ul.appendChild(criar('li', '', l)); });
        caixa.appendChild(ul);
      }, erroFicha);
    });
  };

  /* =====================================================================
     PEDIDOS
     ===================================================================== */

  var linhaItem = function (i) {
    var nome = i.name || i.description || i.productName || i.productId || 'Item';
    var extras = (i.options || []).map(function (o) { return o.name || o.itemName || o.itemId; }).filter(Boolean).join(', ');
    var total = i.total != null ? i.total : (i.unitPrice != null ? i.unitPrice * (i.quantity || 1) : i.price != null ? i.price * (i.quantity || 1) : null);
    return (i.quantity || 1) + '× ' + nome + (extras ? ' (' + extras + ')' : '') + (total != null ? ' — ' + moeda.format(total) : '');
  };

  var carregarPedidos = function (quem) {
    var caixa = $('m-pedidos');
    return ocupar(quem, Cat.mkt('GET', 'orders')).then(function (lista) {
      lista = Array.isArray(lista) ? lista : [];
      caixa.textContent = '';
      $('m-pedidos-vazio').hidden = lista.length > 0;
      var falhos = lista.filter(function (p) { return p.status !== 'integrado'; }).length;
      $('m-pedidos-resumo').textContent = lista.length ? num(lista.length) + ' pedidos' + (falhos ? ' · ' + num(falhos) + ' para reenviar' : '') : '';
      lista.forEach(function (p) {
        var ok = p.status === 'integrado';
        var li = criar('li', 'g-pedido' + (ok ? '' : ' is-falho'));
        var cab = criar('div', 'g-pedido__cab');
        var quem2 = criar('div', 'g-pedido__quem');
        quem2.appendChild(criar('b', '', (p.customer && p.customer.name) || 'Cliente'));
        quem2.appendChild(criar('span', '', dataHora(p.createdAt) + ' · ' + (p.items || []).length + ' item(ns)' + (p.identifier ? ' · ' + p.identifier : '')));
        cab.appendChild(quem2);
        cab.appendChild(criar('strong', 'g-pedido__total', moeda.format(p.total)));
        li.appendChild(cab);
        var pe = criar('div', 'g-pedido__pe');
        pe.appendChild(etiqueta(ok ? 'no Bling: nº ' + (p.externalNumber || p.externalOrderId || '?') : (p.status || 'pendente'), ok ? 'ok' : 'erro'));
        if (!ok && p.error) pe.appendChild(criar('span', 'g-pedido__erro', p.error));
        var ver = botao('Ver itens', 'link-seta');
        ver.setAttribute('data-ver-pedido', p.orderId);
        pe.appendChild(ver);
        if (!ok) {
          var re = botao('Reenviar', 'botao botao--linha g-topo-botao');
          re.setAttribute('data-reenviar', p.orderId);
          pe.appendChild(re);
        }
        li.appendChild(pe);
        var det = criar('div', 'g-pedido__itens');
        det.hidden = true;
        li.appendChild(det);
        caixa.appendChild(li);
      });
    }, falhou);
  };

  var ligarPedidos = function () {
    $('m-pedidos-atualizar').addEventListener('click', function () { carregarPedidos(this); });
    $('m-pedidos').addEventListener('click', function (ev) {
      var ver = ev.target.closest('[data-ver-pedido]');
      var re = ev.target.closest('[data-reenviar]');
      if (ver) {
        var det = ver.closest('.g-pedido').querySelector('.g-pedido__itens');
        if (!det.hidden) { det.hidden = true; return; }
        ocupar(ver, Cat.mkt('GET', 'orders/' + id(ver.getAttribute('data-ver-pedido')))).then(function (p) {
          det.textContent = '';
          var ul = criar('ul', 'g-lista-simples');
          ((p && p.items) || []).forEach(function (i) { ul.appendChild(criar('li', '', linhaItem(i))); });
          det.appendChild(ul);
          if (p && p.notes) det.appendChild(criar('p', 'g-fraco', p.notes));
          ((p && p.warnings) || []).forEach(function (w) { det.appendChild(criar('p', 'g-fraco', 'Aviso do Bling: ' + w)); });
          det.hidden = false;
        }, falhou);
      } else if (re) {
        ocupar(re, Cat.mkt('POST', 'orders/' + id(re.getAttribute('data-reenviar')) + '/retry')).then(function (p) {
          if (p && p.status === 'integrado') G.avisar('Pedido integrado ao Bling');
          else G.avisar((p && p.error) || 'O Bling recusou de novo.', true);
          return carregarPedidos();
        }, falhou);
      }
    });
  };

  /* =====================================================================
     INTEGRAÇÃO: conexão, sincronização, configurações, tabelas, opcionais
     ===================================================================== */

  var carregarConexao = function () {
    return Cat.mkt('GET', 'connections').then(function (lista) {
      estado.conexao = (Array.isArray(lista) ? lista : [])[0] || null;
      desenharSinc();
      return estado.conexao;
    });
  };
  var carregarTabelas = function () {
    return Cat.mkt('GET', 'c/price-tables').then(function (t) { estado.tabelas = Array.isArray(t) ? t : []; });
  };

  /* ---------- Sincronização ---------- */
  var desenharSinc = function (andamento) {
    var c = estado.conexao || {};
    var s = c.sync || {};
    $('m-conexao-nome').textContent = c.name || c.providerName || 'Marketplace';
    var est = $('m-sinc-estado');
    est.textContent = '';
    if (andamento) est.appendChild(etiqueta(andamento, 'aviso'));
    else if (s.lastError) est.appendChild(etiqueta('erro: ' + s.lastError, 'erro'));
    else est.appendChild(etiqueta('última sincronização: ' + dataHora(s.lastSync), 'ok'));
    $('m-sinc-numeros').textContent = s.totalProducts != null ? num(s.totalProducts) + ' produtos · ' + num(s.totalCategories) + ' categorias' : '';
    $('m-sinc-topo').textContent = andamento || (s.lastError ? 'Erro na última sincronização' : 'Atualizado em ' + dataHora(s.lastSync));
  };

  // Progresso de uma carga: mostra os números que o concentrador devolver, sem depender dos nomes.
  var textoProgresso = function (p) {
    if (!p || typeof p !== 'object') return 'sincronizando…';
    var partes = [];
    var etapa = p.stage || p.step || p.etapa || p.phase || p.status;
    if (typeof etapa === 'string') partes.push(etapa);
    for (var k in p) if (typeof p[k] === 'number' && partes.length < 4) partes.push(k + ': ' + num(p[k]));
    return partes.length ? partes.join(' · ') : 'sincronizando…';
  };
  var rodando = function (p) {
    if (!p || typeof p !== 'object') return false;
    if (typeof p.running === 'boolean') return p.running;
    if (typeof p.inProgress === 'boolean') return p.inProgress;
    if (typeof p.emAndamento === 'boolean') return p.emAndamento;
    // o concentrador responde status "concluido" (com finishedAt) quando termina; qualquer outro é carga em curso
    return typeof p.status === 'string' && !/^(|conclu.*|erro.*|error|falh.*|idle|done|finished|parad.*)$/i.test(p.status);
  };

  var depoisDeSincronizar = function (recado) {
    G.avisar(recado);
    return Promise.all([carregarConexao(), carregarProdutos()]).catch(falhou);
  };
  var acompanhar = function (voltas) {
    return Cat.mkt('GET', 'c/sync').then(function (p) {
      if (rodando(p) && voltas < 240) {
        desenharSinc(textoProgresso(p));
        return new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () { return acompanhar(voltas + 1); });
      }
      if (p && p.error) { G.avisar('A sincronização parou: ' + p.error, true); return Promise.all([carregarConexao(), carregarProdutos()]); }
      return depoisDeSincronizar('Sincronização concluída' + (p && p.processed != null ? ': ' + num(p.processed) + ' produtos' : ''));
    });
  };
  var sincronizar = function (caminho, rotulo, quem) {
    desenharSinc(rotulo + '…');
    var botoes = Array.prototype.slice.call(document.querySelectorAll('[data-sinc]'));
    botoes.forEach(function (b) { b.disabled = true; });
    return Cat.mkt('POST', caminho).then(function (r) {
      if (r && r.andamento) return acompanhar(0);
      var feito = r && r.processed != null ? num(r.processed) + ' produtos sincronizados' : r && r.updated != null ? num(r.updated) + ' saldos atualizados' : 'Sincronização concluída';
      return depoisDeSincronizar(feito);
    }).catch(function (e) { falhou(e); desenharSinc(); })
      .then(function () { botoes.forEach(function (b) { b.disabled = false; }); });
  };

  /* ---------- Configurações da conexão ---------- */
  var desenharConfig = function () {
    var caixa = $('m-config');
    caixa.textContent = '';
    var s = (estado.conexao && estado.conexao.settings) || {};
    var f = criar('form', 'g-form');
    f.noValidate = true;
    var c1 = marcar('Sincronizar o estoque', s.syncStock, 'Traz os saldos do Bling junto com os produtos.');
    var c2 = marcar('Mostrar produtos sem estoque', s.showOutOfStock, 'Desligado, eles somem da loja.');
    var c3 = marcar('Aceitar pedido sem estoque', s.allowOutOfStockSale, 'Ligado, a cliente consegue pedir mesmo com saldo zerado.');
    var c4 = marcar('Só produtos ativos', s.activeOnly, 'Ignora os inativos do Bling.');
    var c5 = marcar('Travar a tabela de preço', s.lockPriceTable, 'O atendimento não consegue trocar de tabela ao gerar pedido.');
    var marcas = criar('div', 'g-marcas');
    [c1, c2, c3, c4, c5].forEach(function (c) { marcas.appendChild(c); });
    f.appendChild(marcas);
    var tabela = escolher([['', 'Preço de cadastro (sem tabela)']].concat(estado.tabelas.map(function (t) {
      return [t.tableId, t.name + (t.readOnly ? ' (do Bling)' : '')];
    })), s.defaultPriceTableId || '');
    var prazo = entrada('number', s.deliveryDays != null ? s.deliveryDays : 1, { min: 0, max: 90, step: 1 });
    var dep = entrada('text', s.warehouseId || '', { maxlength: 40 });
    var loja = entrada('text', s.storeId || '', { maxlength: 40 });
    var sit = entrada('text', s.orderStatusId || '', { maxlength: 40 });
    var forma = entrada('text', s.paymentMethodId || '', { maxlength: 40 });
    var vend = entrada('text', s.salesPersonId || '', { maxlength: 40 });
    var grade = criar('div', 'g-grade-campos');
    grade.appendChild(campo('Tabela de preço da loja', tabela, 'Vale na vitrine e nos pedidos.'));
    grade.appendChild(campo('Prazo de entrega (dias)', prazo));
    grade.appendChild(campo('Depósito (id no Bling)', dep, 'Vazio = todos.'));
    grade.appendChild(campo('Loja (id no Bling)', loja));
    grade.appendChild(campo('Situação do pedido (id)', sit));
    grade.appendChild(campo('Forma de pagamento (id)', forma));
    grade.appendChild(campo('Vendedor (id)', vend));
    f.appendChild(grade);
    f.appendChild(criar('p', 'g-fraco', 'Os ids de loja, situação, forma de pagamento e vendedor são os do Bling e entram no pedido gerado. Na dúvida, deixe como está.'));
    var salvar = criar('button', 'botao', 'Salvar configurações');
    salvar.type = 'submit';
    f.appendChild(salvar);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var corpo = {
        syncStock: c1.caixa.checked, showOutOfStock: c2.caixa.checked, allowOutOfStockSale: c3.caixa.checked,
        warehouseId: dep.value.trim(), activeOnly: c4.caixa.checked, defaultPriceTableId: tabela.value,
        lockPriceTable: c5.caixa.checked, storeId: loja.value.trim(), orderStatusId: sit.value.trim(),
        paymentMethodId: forma.value.trim(), salesPersonId: vend.value.trim(), deliveryDays: Math.max(0, Number(prazo.value) || 0)
      };
      ocupar(salvar, Cat.mkt('PUT', 'c/settings', corpo)).then(function () {
        if (estado.conexao) estado.conexao.settings = corpo;
        G.avisar('Configurações salvas');
        return carregarProdutos();
      }).catch(falhou);
    });
    caixa.appendChild(f);
  };

  /* ---------- Tabelas de preço ---------- */
  var tabelaAberta = '';

  var formTabela = function (t) {
    var f = criar('form', 'g-form g-sub');
    f.noValidate = true;
    var nome = entrada('text', t ? t.name : '', { maxlength: 60, placeholder: 'Ex.: Promoção de verão' });
    var fator = t && t.factor ? t.factor : { type: 0, value: 0 };
    var tipo = escolher([['0', 'Preços fixos por produto'], ['1', 'Percentual sobre o preço (%)'], ['2', 'Valor somado ao preço (R$)']], fator.type || 0);
    var valor = entrada('number', fator.value || 0, { step: '0.01' });
    var de = entrada('date', t && t.validFrom ? String(t.validFrom).slice(0, 10) : '');
    var ate = entrada('date', t && t.validUntil ? String(t.validUntil).slice(0, 10) : '');
    var ativa = marcar('Tabela ativa', !t || t.active !== false);
    var grade = criar('div', 'g-grade-campos');
    grade.appendChild(campo('Nome da tabela', nome));
    grade.appendChild(campo('Como calcula', tipo));
    grade.appendChild(campo('Valor do fator', valor, 'Negativo = desconto. Ex.: -10 com percentual dá 10% a menos.'));
    grade.appendChild(campo('Vale a partir de', de));
    grade.appendChild(campo('Vale até', ate));
    f.appendChild(grade);
    f.appendChild(ativa);
    var pe = criar('div', 'g-dialogo__pe');
    var salvar = criar('button', 'botao', t ? 'Salvar tabela' : 'Criar tabela');
    salvar.type = 'submit';
    pe.appendChild(salvar);
    f.appendChild(pe);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!nome.value.trim()) { nome.focus(); return; }
      var ft = Number(tipo.value) || 0;
      var fv = ft ? Number(valor.value) || 0 : 0;
      // a coleção usa fatorTipo/fatorValor e a tela do concentrador, factorType/factorValue: vão os dois
      var corpo = {
        tableId: t ? t.tableId : null, name: nome.value.trim(), active: ativa.caixa.checked,
        fatorTipo: ft, fatorValor: fv, factorType: ft, factorValue: fv,
        validFrom: de.value || null, validUntil: ate.value || null
      };
      ocupar(salvar, Cat.mkt('POST', 'c/price-tables', corpo)).then(function (r) {
        if (r && r.tableId) tabelaAberta = r.tableId;
        G.avisar('Tabela salva');
        return recarregarTabelas();
      }).catch(falhou);
    });
    return f;
  };

  var itensTabela = function (t, caixa) {
    caixa.textContent = '';
    caixa.appendChild(criar('p', 'g-fraco', 'Carregando os preços…'));
    return Cat.mkt('GET', 'c/price-tables/' + id(t.tableId) + '/items').then(function (itens) {
      caixa.textContent = '';
      itens = Array.isArray(itens) ? itens : [];
      caixa.appendChild(criar('h4', 'g-bloco__sub', 'Preços fixos nesta tabela'));
      if (!itens.length) caixa.appendChild(criar('p', 'g-fraco', 'Nenhum preço fixo. Produto fora da tabela usa o fator ou o preço de cadastro.'));
      var ul = criar('ul', 'g-lista-simples');
      itens.forEach(function (i) {
        var li = criar('li', 'g-linha');
        li.appendChild(criar('span', '', (i.name || i.productId) + ' — de ' + moeda.format(i.sourcePrice) + ' por ' + moeda.format(i.price)));
        if (!t.readOnly) li.appendChild(G.botaoIcone('lixo', 'Tirar o preço fixo de ' + (i.name || i.productId), { 'tirar-preco': i.productId }, 'g-acao--perigo'));
        ul.appendChild(li);
      });
      caixa.appendChild(ul);
      if (t.readOnly) return;
      // fixar preço de um produto
      var linha = criar('form', 'g-linha-nova');
      var sel = escolher([['', 'Escolha o produto']].concat(estado.produtos.map(function (p) {
        return [p.mkt, p.nome + ' (' + moeda.format(p.precoOrigem) + ')'];
      })), '');
      var preco = entrada('text', '', { inputmode: 'decimal', placeholder: '0,00' });
      linha.appendChild(campo('Produto', sel));
      linha.appendChild(campo('Preço nesta tabela', preco));
      var fixar = criar('button', 'botao botao--linha', 'Fixar preço');
      fixar.type = 'submit';
      linha.appendChild(fixar);
      linha.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var v = G.precoDe(preco.value);
        if (!sel.value || !(v > 0)) { G.avisar('Escolha o produto e informe o preço.', true); return; }
        ocupar(fixar, Cat.mkt('PUT', 'c/price-tables/' + id(t.tableId) + '/items', { items: [{ productId: sel.value, price: v }] }))
          .then(function () { G.avisar('Preço fixado'); return itensTabela(t, caixa); }).catch(falhou);
      });
      caixa.appendChild(linha);
      ul.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-tirar-preco]');
        if (!b) return;
        ocupar(b, Cat.mkt('DELETE', 'c/price-tables/' + id(t.tableId) + '/items/' + id(b.getAttribute('data-tirar-preco'))))
          .then(function () { return itensTabela(t, caixa); }).catch(falhou);
      });
    }, function (e) { caixa.textContent = ''; caixa.appendChild(criar('p', 'g-erro', e.message)); });
  };

  var desenharTabelas = function () {
    var caixa = $('m-tabelas');
    caixa.textContent = '';
    var padrao = ((estado.conexao && estado.conexao.settings) || {}).defaultPriceTableId;
    if (!estado.tabelas.length) caixa.appendChild(criar('p', 'g-fraco', 'Nenhuma tabela ainda. Sem tabela, a loja usa o preço de cadastro do Bling.'));
    estado.tabelas.forEach(function (t) {
      var item = criar('div', 'g-item');
      var cab = criar('div', 'g-item__cab');
      var nome = criar('div', 'g-item__nome');
      nome.appendChild(criar('b', '', t.name));
      nome.appendChild(etiqueta(t.readOnly ? 'do Bling' : 'do site', t.readOnly ? '' : 'ok'));
      if (t.tableId === padrao) nome.appendChild(etiqueta('em uso na loja', 'ok'));
      if (t.valid === false) nome.appendChild(etiqueta('fora de vigência', 'aviso'));
      nome.appendChild(criar('small', '', t.factor && t.factor.type ? 'fator ' + (t.factor.type === 1 ? t.factor.value + '%' : moeda.format(t.factor.value)) : 'preços fixos por produto'));
      cab.appendChild(nome);
      cab.appendChild(G.botaoIcone('editar', (t.readOnly ? 'Ver ' : 'Editar ') + t.name, { tabela: t.tableId }));
      if (!t.readOnly) cab.appendChild(G.botaoIcone('lixo', 'Excluir ' + t.name, { 'excluir-tabela': t.tableId }, 'g-acao--perigo'));
      item.appendChild(cab);
      if (tabelaAberta === t.tableId) {
        var corpo = criar('div', 'g-item__corpo');
        if (!t.readOnly) corpo.appendChild(formTabela(t));
        var itens = criar('div');
        corpo.appendChild(itens);
        item.appendChild(corpo);
        itensTabela(t, itens);
      }
      caixa.appendChild(item);
    });
    if (tabelaAberta === 'nova') {
      var novo = criar('div', 'g-item');
      novo.appendChild(formTabela(null));
      caixa.appendChild(novo);
    }
  };
  var recarregarTabelas = function () {
    return carregarTabelas().then(function () { desenharTabelas(); desenharConfig(); });
  };

  /* ---------- Opcionais e adicionais ---------- */
  var grupoAberto = '';

  var nomeCategoria = function (cid) {
    var c = estado.categorias.filter(function (x) { return String(x.categoryId) === String(cid); })[0];
    return c ? c.description : cid;
  };
  var nomeProduto = function (pid) {
    var p = estado.produtos.filter(function (x) { return x.mkt === String(pid); })[0];
    return p ? p.nome : pid;
  };

  var formGrupo = function (g) {
    var f = criar('form', 'g-form g-sub');
    f.noValidate = true;
    var nome = entrada('text', g ? g.name : '', { maxlength: 60, placeholder: 'Ex.: Cor, Tamanho, Embalagem para presente' });
    var tipo = escolher([['opcional', 'Escolha sem custo (cor, tom, tamanho)'], ['adicional', 'Adicional com preço (embrulho, brinde)']], g ? g.type : 'opcional');
    var escopo = escolher([['produto', 'Um produto'], ['categoria', 'Todos os produtos de uma categoria']], g && g.categoryId ? 'categoria' : 'produto');
    var prod = escolher([['', 'Escolha o produto']].concat(estado.produtos.map(function (p) { return [p.mkt, p.nome]; })), g ? g.productId || '' : '');
    var cat = escolher([['', 'Escolha a categoria']].concat(estado.categorias.map(function (c) { return [String(c.categoryId), c.description]; })), g ? g.categoryId || '' : '');
    var obrig = marcar('A cliente precisa escolher', g && g.required);
    var min = entrada('number', g ? g.minChoices || 0 : 0, { min: 0, max: 20 });
    var max = entrada('number', g ? g.maxChoices || 0 : 1, { min: 0, max: 20 });
    var linhas = criar('textarea');
    linhas.rows = 5;
    linhas.placeholder = 'Um por linha. Com preço: Embrulho; 6,00';
    linhas.value = ((g && g.items) || []).map(function (i) { return i.name + (Number(i.price) > 0 ? '; ' + G.precoTexto(Number(i.price)) : ''); }).join('\n');
    var grade = criar('div', 'g-grade-campos');
    grade.appendChild(campo('Nome do grupo', nome));
    grade.appendChild(campo('Tipo', tipo));
    grade.appendChild(campo('Vale para', escopo));
    var cProd = campo('Produto', prod);
    var cCat = campo('Categoria', cat);
    grade.appendChild(cProd);
    grade.appendChild(cCat);
    grade.appendChild(campo('Mínimo de escolhas', min));
    grade.appendChild(campo('Máximo de escolhas', max, '1 = escolha única (o chat da loja pergunta). 0 = sem limite.'));
    f.appendChild(grade);
    f.appendChild(obrig);
    f.appendChild(campo('Itens', linhas));
    var trocar = function () { cProd.hidden = escopo.value !== 'produto'; cCat.hidden = escopo.value !== 'categoria'; };
    escopo.addEventListener('change', trocar);
    trocar();
    var pe = criar('div', 'g-dialogo__pe');
    var salvar = criar('button', 'botao', g ? 'Salvar grupo' : 'Criar grupo');
    salvar.type = 'submit';
    pe.appendChild(salvar);
    f.appendChild(pe);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var antigos = {};
      ((g && g.items) || []).forEach(function (i) { antigos[i.name] = i; });
      var itens = linhas.value.split('\n').map(function (l, n) {
        var partes = l.split(';');
        var nm = partes[0].trim();
        var a = antigos[nm] || {};
        return { itemId: a.itemId || '', name: nm, price: partes[1] ? G.precoDe(partes[1]) || 0 : 0, productId: a.productId || '', active: true, sortOrder: n + 1 };
      }).filter(function (i) { return i.name; });
      var noProduto = escopo.value === 'produto';
      if (!nome.value.trim()) { nome.focus(); return; }
      if (noProduto ? !prod.value : !cat.value) { G.avisar(noProduto ? 'Escolha o produto.' : 'Escolha a categoria.', true); return; }
      if (!itens.length) { G.avisar('Escreva ao menos um item.', true); linhas.focus(); return; }
      var corpo = {
        groupId: g ? g.groupId : '', productId: noProduto ? prod.value : '', categoryId: noProduto ? '' : cat.value,
        name: nome.value.trim(), type: tipo.value, required: obrig.caixa.checked,
        minChoices: Math.max(0, Number(min.value) || 0), maxChoices: Math.max(0, Number(max.value) || 0),
        sortOrder: g ? g.sortOrder || 0 : 0, items: itens
      };
      ocupar(salvar, Cat.mkt('POST', 'c/options', corpo)).then(function () {
        grupoAberto = '';
        G.avisar('Grupo salvo');
        return carregarGrupos();
      }).catch(falhou);
    });
    return f;
  };

  var desenharGrupos = function () {
    var caixa = $('m-grupos');
    caixa.textContent = '';
    if (!estado.grupos.length) caixa.appendChild(criar('p', 'g-fraco', 'Nenhum grupo. Use para cor, tom, tamanho ou um adicional como embrulho para presente.'));
    estado.grupos.forEach(function (g) {
      var item = criar('div', 'g-item');
      var cab = criar('div', 'g-item__cab');
      var nome = criar('div', 'g-item__nome');
      nome.appendChild(criar('b', '', g.name));
      nome.appendChild(etiqueta(g.type === 'adicional' ? 'adicional' : 'opcional'));
      if (g.required) nome.appendChild(etiqueta('obrigatório', 'aviso'));
      nome.appendChild(criar('small', '', (g.productId ? 'produto: ' + nomeProduto(g.productId) : 'categoria: ' + nomeCategoria(g.categoryId)) +
        ' · ' + (g.items || []).map(function (i) { return i.name; }).join(', ')));
      cab.appendChild(nome);
      cab.appendChild(G.botaoIcone('editar', 'Editar ' + g.name, { grupo: g.groupId }));
      cab.appendChild(G.botaoIcone('lixo', 'Excluir ' + g.name, { 'excluir-grupo': g.groupId }, 'g-acao--perigo'));
      item.appendChild(cab);
      if (grupoAberto === g.groupId) item.appendChild(formGrupo(g));
      caixa.appendChild(item);
    });
    if (grupoAberto === 'novo') {
      var novo = criar('div', 'g-item');
      novo.appendChild(formGrupo(null));
      caixa.appendChild(novo);
    }
  };
  var carregarGrupos = function () {
    return Cat.mkt('GET', 'c/options').then(function (g) { estado.grupos = Array.isArray(g) ? g : []; desenharGrupos(); });
  };

  var ligarIntegracao = function () {
    Array.prototype.forEach.call(document.querySelectorAll('[data-sinc]'), function (b) {
      b.addEventListener('click', function () {
        var qual = b.getAttribute('data-sinc');
        if (qual === 'completa') {
          G.confirmar('Fazer a carga completa?', 'Relê o catálogo inteiro do Bling. Em catálogos grandes leva alguns minutos; a loja continua no ar enquanto isso.', 'Carga completa').then(function (sim) {
            if (sim) sincronizar('c/sync?full=true', 'carga completa');
          });
        } else if (qual === 'estoque') sincronizar('c/sync/stock', 'atualizando o estoque');
        else sincronizar('c/sync?full=false', 'sincronizando');
      });
    });

    $('m-limpar').addEventListener('click', function () {
      G.confirmar('Limpar o catálogo do site?', 'Apaga produtos, categorias, tabelas e opcionais guardados para a loja. O Bling não é alterado, mas a loja fica vazia até a próxima carga completa.', 'Limpar catálogo').then(function (sim) {
        if (!sim) return;
        Cat.mkt('DELETE', 'c/catalog').then(function () { return depoisDeSincronizar('Catálogo limpo. Rode a carga completa para trazer os produtos de novo.'); }).catch(falhou);
      });
    });

    $('form-m-nome').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nome = $('m-nome').value.trim();
      if (!nome) return;
      ocupar(ev.target.querySelector('button'), Cat.mkt('PUT', 'c/name', { name: nome })).then(function () {
        if (estado.conexao) estado.conexao.name = nome;
        desenharSinc();
        G.avisar('Nome da conexão alterado');
      }).catch(falhou);
    });

    $('m-tabela-nova').addEventListener('click', function () { tabelaAberta = tabelaAberta === 'nova' ? '' : 'nova'; desenharTabelas(); });
    $('m-tabelas-importar').addEventListener('click', function () {
      ocupar(this, Cat.mkt('POST', 'c/price-tables/import')).then(function (r) {
        G.avisar(r && r.imported != null ? num(r.imported) + ' tabela(s) trazida(s) do Bling' : 'Tabelas do Bling atualizadas');
        return recarregarTabelas();
      }).catch(falhou);
    });
    $('m-tabelas').addEventListener('click', function (ev) {
      var abrir = ev.target.closest('[data-tabela]');
      var excluir = ev.target.closest('[data-excluir-tabela]');
      if (abrir) {
        var t = abrir.getAttribute('data-tabela');
        tabelaAberta = tabelaAberta === t ? '' : t;
        desenharTabelas();
      } else if (excluir) {
        G.confirmar('Excluir esta tabela?', 'Os produtos voltam ao preço de cadastro do Bling.', 'Excluir').then(function (sim) {
          if (!sim) return;
          Cat.mkt('DELETE', 'c/price-tables/' + id(excluir.getAttribute('data-excluir-tabela'))).then(function () {
            G.avisar('Tabela excluída');
            return Promise.all([recarregarTabelas(), carregarProdutos()]);
          }).catch(falhou);
        });
      }
    });

    $('m-grupo-novo').addEventListener('click', function () { grupoAberto = grupoAberto === 'novo' ? '' : 'novo'; desenharGrupos(); });
    $('m-grupos').addEventListener('click', function (ev) {
      var abrir = ev.target.closest('[data-grupo]');
      var excluir = ev.target.closest('[data-excluir-grupo]');
      if (abrir) {
        var g = abrir.getAttribute('data-grupo');
        grupoAberto = grupoAberto === g ? '' : g;
        desenharGrupos();
      } else if (excluir) {
        G.confirmar('Excluir este grupo?', 'As opções deixam de aparecer na loja.', 'Excluir').then(function (sim) {
          if (!sim) return;
          Cat.mkt('DELETE', 'c/options/' + id(excluir.getAttribute('data-excluir-grupo'))).then(function () {
            G.avisar('Grupo excluído');
            return carregarGrupos();
          }).catch(falhou);
        });
      }
    });
  };

  /* =====================================================================
     PARTIDA
     ===================================================================== */

  // Chamado pela gerência quando o painel abre. Devolve true se a loja é do marketplace.
  var iniciar = function () {
    var m = Cat.mercado();
    var ligado = !!m && Cat.modo() === 'real';
    ['mprodutos', 'mpedidos', 'mintegracao'].forEach(function (a) { $('aba-' + a).hidden = !ligado; });
    $('aba-pontos').hidden = ligado;
    $('m-sinc-topo-caixa').hidden = !ligado;
    if (!ligado) return false;
    document.body.classList.toggle('sem-gestao', !m.gestao);
    $('m-sem-gestao').hidden = m.gestao;
    if (!estado.pronto) {
      estado.pronto = true;
      ligarFicha();
      ligarPedidos();
      ligarIntegracao();
    }
    G.abrirAba('mprodutos');
    carregarProdutos().catch(falhou);
    carregarConexao().then(function (c) {
      $('m-nome').value = (c && c.name) || '';
      return carregarTabelas();
    }).then(function () {
      desenharConfig();
      desenharTabelas();
    }).catch(falhou);
    carregarPedidos();
    if (m.gestao) carregarGrupos().catch(falhou);
    return true;
  };

  window.CondessaGerenteLoja = { iniciar: iniciar };
})();
