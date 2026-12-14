/* Agendamento do Studio (/agendamento).

   Fluxo: início → 1 procedimentos → 2 dia (por semana) e horário → 3 seus dados → Pix → confirmado.
   O horário só vai para a agenda da Trinks depois que o Pix do sinal é aprovado
   (quem grava é o backend em api/, ao receber a confirmação do Mercado Pago).

   Vários procedimentos (até 4): são marcados em sequência a partir do horário
   escolhido; cada um fica com uma profissional livre naquela hora (de preferência
   a mesma do anterior). Na Trinks vira um agendamento por procedimento.

   Dois modos, escolhidos sozinhos ao abrir:
   - real: api/index.php responde com { modo: "real" } (chaves configuradas);
   - demonstração: sem backend ou sem chaves. Horários fictícios, Pix simulado,
     nada é cobrado nem gravado na Trinks. Um aviso fica visível no topo.

   Parâmetros de entrada (vindos dos botões do Studio):
   ?servico=<id>    abre direto no passo 2 com o procedimento escolhido
   ?categoria=<id>  abre no passo 1 já filtrado */
(function () {
  'use strict';

  var MAX_SERVICOS = 4;
  var raiz = document.documentElement;
  var $ = function (s, b) { return (b || document).querySelector(s); };
  var $$ = function (s, b) { return Array.prototype.slice.call((b || document).querySelectorAll(s)); };
  var comFx = function () { return raiz.classList.contains('fx'); };

  /* ---------- Pequenos utilitários ---------- */

  // h('div.classe', { atributo }, [filhos ou texto]) — monta DOM sem innerHTML.
  var h = function (tag, attrs, filhos) {
    var p = tag.split('.');
    var e = document.createElement(p[0]);
    if (p.length > 1) e.className = p.slice(1).join(' ');
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'texto') e.textContent = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (filhos || []).forEach(function (f) {
      if (f === null || f === undefined || f === false) return;
      e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f);
    });
    return e;
  };

  var moeda = function (v) {
    return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  var moedaCheia = function (v) {
    return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var duracao = function (m) {
    var hh = Math.floor(m / 60), mm = m % 60;
    return (hh ? hh + 'h' : '') + (hh && mm ? ' ' : '') + (mm ? mm + 'min' : '');
  };
  var doisDig = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoDia = function (d) { return d.getFullYear() + '-' + doisDig(d.getMonth() + 1) + '-' + doisDig(d.getDate()); };
  var deIso = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
  var SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var SEMANA_LONGA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  var diaLongo = function (iso) {
    var d = deIso(iso);
    return SEMANA_LONGA[d.getDay()] + ', ' + d.getDate() + ' ' + MESES[d.getMonth()];
  };
  var minutos = function (t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; };
  var hhmm = function (m) { m = ((m % 1440) + 1440) % 1440; return doisDig(Math.floor(m / 60)) + ':' + doisDig(m % 60); };
  var soDigitos = function (s) { return String(s || '').replace(/\D/g, ''); };
  var mascaraTel = function (s) {
    var d = soDigitos(s).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  };
  var guardar = function (k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } };
  var ler = function (k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } };

  /* ---------- Estado ---------- */

  var C = null;           // catálogo (assets/data/agenda.json)
  var api = null;         // adaptador real ou demonstração
  var est = {
    cat: 'todos',
    servicos: [],         // procedimentos escolhidos, na ordem em que serão feitos
    data: null,           // 'AAAA-MM-DD'
    semana: 0,            // semana mostrada no seletor de dias (0 = a que começa hoje)
    hora: null,           // 'HH:MM'
    prof: null,           // id da profissional ou null (qualquer) — só com 1 procedimento
    agenda: null,         // resposta de horários do dia
    reserva: null         // reserva criada (aguardando pagamento / confirmada)
  };
  var cacheHorarios = {};

  var servicoPorId = function (id) {
    if (id === 'avaliacao') return C.avaliacao || null;
    for (var i = 0; i < C.servicos.length; i++) if (C.servicos[i].id === id) return C.servicos[i];
    return null;
  };

  /* Regras da gerência (página /gerente): cada procedimento pode ser marcado pela
     agenda online, só pelo WhatsApp, só depois de uma avaliação, ou ficar fora da
     agenda; ela também muda nome, preço, duração e foto e cria procedimentos novos.
     A avaliação é um horário próprio, pago inteiro no Pix. */
  var aplicarRegras = function (ag) {
    ag = ag || { modos: {}, avaliacao: {}, servicos: {} };
    if (window.CondessaCatalogo) C.servicos = window.CondessaCatalogo.studio(C, ag);
    else C.servicos.forEach(function (s) { s.modo = s.modo || 'online'; });
    // Com a agenda real, só entra online o que tem o serviço cadastrado na Trinks.
    if (api.modo === 'real') C.servicos.forEach(function (s) { if (s.modo === 'online' && !s.trinksId) s.modo = 'whatsapp'; });
    var av = ag.avaliacao || {};
    C.avaliacao = av.preco > 0 ? {
      id: 'avaliacao', cat: 'olhar', nome: 'Avaliação', minutos: av.minutos || 30, preco: av.preco,
      img: 'assets/img/proc-sobrancelhas.webp', sinalIntegral: true, abate: av.abate !== false, trinksId: av.trinksId || 0
    } : null;
  };
  // No modo real a avaliação só entra na agenda se tiver o serviço da Trinks cadastrado.
  var avaliacaoAgendavel = function () {
    return !!C.avaliacao && (api.modo === 'demo' || C.avaliacao.trinksId > 0);
  };
  var avaliacaoPara = function (s) {
    var a = {};
    for (var k in C.avaliacao) a[k] = C.avaliacao[k];
    a.sub = 'para ' + nomeServico(s);
    a.cat = s.cat;
    a.img = s.img;
    a.para = nomeServico(s);
    a.aviso = 'A avaliação é paga inteira no Pix (' + moeda(a.preco) + ')' +
      (a.abate ? ' e esse valor é abatido do procedimento quando você fizer.' : '.');
    return a;
  };
  var sinalDoPacote = function (lista) {
    var preco = 0;
    lista.forEach(function (s) { preco += s.preco; });
    return lista.length === 1 && lista[0].sinalIntegral ? preco : sinalDe(preco);
  };
  var categoria = function (id) {
    for (var i = 0; i < C.categorias.length; i++) if (C.categorias[i].id === id) return C.categorias[i];
    return null;
  };
  var sinalDe = function (preco) {
    var r = C.regras;
    var v = Math.max(r.sinalMinimo, Math.round(preco * r.sinalPercentual) / 100);
    return Math.min(preco, v);
  };
  var nomeServico = function (s) { return s.nome + (s.sub ? ' · ' + s.sub : ''); };

  // O que aparece como valor no cartão: cursos e alguns pacotes não mostram preço;
  // quem não marca direto na agenda mostra só o valor, sem a duração.
  var valorServico = function (s) {
    if (s.semPreco) {
      if (s.modo === 'avaliacao') return 'Valor definido na avaliação';
      return s.cat === 'cursos' ? 'Datas e valores pelo WhatsApp' : 'Valor pelo WhatsApp';
    }
    var preco = (s.aPartir ? 'a partir de ' : '') + moeda(s.preco);
    if (s.modo !== 'online') return preco.charAt(0).toUpperCase() + preco.slice(1);
    return duracao(s.minutos) + ' · ' + preco;
  };

  // Resumo de uma lista de procedimentos: total, duração e nome curto.
  var pacote = function (lista) {
    var min = 0, preco = 0;
    lista.forEach(function (s) { min += s.minutos; preco += s.preco; });
    return {
      ids: lista.map(function (s) { return s.id; }),
      minutos: min,
      preco: preco,
      nome: !lista.length ? 'Nenhum procedimento' : lista.length === 1 ? nomeServico(lista[0]) : lista.length + ' procedimentos',
      nomes: lista.map(nomeServico).join(' + ')
    };
  };
  var multiplo = function () { return est.servicos.length > 1; };
  var servicosDe = function (r) {
    var ids = r.servicos || (r.servico ? String(r.servico).split(',') : []);
    return ids.map(servicoPorId).filter(Boolean);
  };
  var chaveAgenda = function (lista, data) { return lista.map(function (s) { return s.id; }).join('+') + '|' + data; };

  /* Monta a sequência a partir dos horários livres de cada procedimento.
     mapas[i] = { 'HH:MM': [ids de profissionais livres] } para o procedimento i.
     Mesma regra do backend (api/nucleo.php, planoDoDia). */
  var planejar = function (lista, mapas) {
    var saida = [];
    Object.keys(mapas[0]).sort().forEach(function (inicio) {
      var t = minutos(inicio), anterior = null, plano = [];
      for (var i = 0; i < lista.length; i++) {
        var ids = mapas[i][hhmm(t)];
        if (!ids || !ids.length) return;
        var escolhido = anterior !== null && ids.indexOf(anterior) >= 0 ? anterior : ids[0];
        plano.push({ servico: lista[i].id, hora: hhmm(t), minutos: lista[i].minutos, profissionalId: escolhido, profissionais: ids });
        anterior = escolhido;
        t += lista[i].minutos;
      }
      saida.push({ hora: inicio, profissionais: lista.length === 1 ? mapas[0][inicio] : [], plano: plano });
    });
    return saida;
  };

  /* ---------- Adaptador real (api/index.php) ---------- */

  var ApiReal = function (base) {
    var chamar = function (acao, params, corpo) {
      var url = base + '?acao=' + encodeURIComponent(acao);
      Object.keys(params || {}).forEach(function (k) { url += '&' + k + '=' + encodeURIComponent(params[k]); });
      return fetch(url, {
        method: corpo ? 'POST' : 'GET',
        headers: corpo ? { 'Content-Type': 'application/json' } : {},
        body: corpo ? JSON.stringify(corpo) : undefined,
        cache: 'no-store'
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || j.erro) {
            var e = new Error(j.erro || 'Não foi possível falar com a agenda agora. Tente de novo em instantes.');
            e.codigo = j.codigo;
            throw e;
          }
          return j;
        });
      });
    };
    return {
      modo: 'real',
      horarios: function (lista, data) { return chamar('horarios', { servicos: pacote(lista).ids.join(','), data: data }); },
      reservar: function (dados) { return chamar('reservar', null, dados); },
      status: function (token) { return chamar('status', { token: token }); },
      liberar: function (token) { return chamar('liberar', null, { token: token }); },
      consultar: function (codigo, telefone) { return chamar('consultar', null, { codigo: codigo, telefone: telefone }); }
    };
  };

  /* ---------- Adaptador de demonstração (sem backend) ---------- */

  var ApiDemo = function () {
    var CHAVE = 'condessa-agenda-demo';
    var todas = function () { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return {}; } };
    var salvar = function (m) { try { localStorage.setItem(CHAVE, JSON.stringify(m)); } catch (e) { /* ok */ } };
    var esperar = function (v, ms) { return new Promise(function (ok) { setTimeout(function () { ok(v); }, ms || 350); }); };
    var falhar = function (msg) { return new Promise(function (_, no) { setTimeout(function () { no(new Error(msg)); }, 300); }); };

    // Gerador previsível: o mesmo dia e serviço mostram sempre os mesmos horários.
    var semente = function (txt) { var x = 2166136261; for (var i = 0; i < txt.length; i++) { x ^= txt.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
    var aleatorio = function (s) { return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

    // quem atende o procedimento: porServico vale antes de porCategoria;
    // a mesma pessoa tem o mesmo id em qualquer procedimento (ex.: Tamires)
    var profissionaisDe = function (servico) {
      var r = C.demo.responsaveis;
      var nomes = r.porServico[servico.id] || r.porCategoria[servico.cat] || ['Equipe'];
      return nomes.map(function (nome) {
        return { id: 'demo-' + nome.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''), nome: nome };
      });
    };

    // horários livres de um procedimento: { 'HH:MM': [ids] }
    var mapaDe = function (servico, data) {
      var d = deIso(data);
      var mapa = {};
      if (C.demo.fechadoDiasSemana.indexOf(d.getDay()) >= 0) return mapa;
      var abre = minutos(C.demo.abre), fecha = minutos(C.demo.fecha);
      var passo = C.regras.intervaloMinutos;
      var agora = new Date();
      var limite = isoDia(agora) === data ? agora.getHours() * 60 + agora.getMinutes() + C.regras.antecedenciaMinutos : -1;
      // itens de reservas da demonstração ocupam a profissional pelo tempo todo
      var ocupados = [];
      var res = todas();
      Object.keys(res).forEach(function (k) {
        var r = res[k];
        if (r.data !== data || r.status === 'expirada' || r.status === 'cancelada') return;
        (r.itens || []).forEach(function (i) { ocupados.push(i); });
      });
      profissionaisDe(servico).forEach(function (p) {
        var rnd = aleatorio(semente(data + p.id));
        for (var m = abre; m + servico.minutos <= fecha; m += passo) {
          var livre = rnd() >= 0.38; // a agenda da pessoa no dia, igual para qualquer serviço
          if (m < limite || !livre) continue;
          var choca = ocupados.some(function (i) {
            var a = minutos(i.hora);
            return i.profissionalId === p.id && m < a + i.minutos && a < m + servico.minutos;
          });
          if (!choca) (mapa[hhmm(m)] = mapa[hhmm(m)] || []).push(p.id);
        }
      });
      return mapa;
    };

    var agendaDe = function (lista, data) {
      var profs = {}, responsaveis = {};
      lista.forEach(function (s) {
        responsaveis[s.id] = profissionaisDe(s).map(function (p) { profs[p.id] = p; return p.id; });
      });
      return {
        profissionais: Object.keys(profs).map(function (k) { return profs[k]; }),
        responsaveis: responsaveis,
        horarios: planejar(lista, lista.map(function (s) { return mapaDe(s, data); }))
      };
    };

    var novoCodigo = function () {
      var a = 'ACDEFGHJKMNPQRTUVWXY34679', s = 'CDS-';
      for (var i = 0; i < 4; i++) s += a.charAt(Math.floor(Math.random() * a.length));
      return s;
    };

    var publico = function (r) {
      var copia = Object.assign({}, r);
      delete copia.telefone;
      delete copia.email;
      return copia;
    };

    var atualizar = function (r) {
      if (r.status === 'aguardando' && Date.now() > r.expiraEm) r.status = 'expirada';
      return r;
    };

    var ocupado = 'Esse horário acabou de ser ocupado. Escolha outro, por favor.';

    return {
      modo: 'demo',
      horarios: function (lista, data) { return esperar(agendaDe(lista, data), 450); },
      reservar: function (dados) {
        var lista = (dados.servicos || []).map(servicoPorId).filter(Boolean);
        if (!lista.length) return falhar('Procedimento não encontrado.');
        var agenda = agendaDe(lista, dados.data);
        var livre = agenda.horarios.filter(function (x) { return x.hora === dados.hora; })[0];
        if (!livre) return falhar(ocupado);
        var plano = livre.plano.map(function (e) { return Object.assign({}, e); });
        if (lista.length === 1 && dados.profissionalId) {
          if (plano[0].profissionais.indexOf(dados.profissionalId) < 0) return falhar(ocupado);
          plano[0].profissionalId = dados.profissionalId;
        }
        var nomeDe = function (id) { var p = agenda.profissionais.filter(function (x) { return x.id === id; })[0]; return p ? p.nome : ''; };
        var itens = plano.map(function (e) {
          var s = servicoPorId(e.servico);
          return { servico: e.servico, hora: e.hora, minutos: e.minutos, profissionalId: e.profissionalId, profissional: nomeDe(e.profissionalId), preco: s.preco };
        });
        var p = pacote(lista);
        var codigo = novoCodigo();
        var nomes = [];
        itens.forEach(function (i) { if (i.profissional && nomes.indexOf(i.profissional) < 0) nomes.push(i.profissional); });
        var r = {
          codigo: codigo,
          token: codigo + '-' + Math.random().toString(36).slice(2, 10),
          status: 'aguardando',
          servicos: p.ids,
          itens: itens,
          data: dados.data,
          hora: dados.hora,
          minutos: p.minutos,
          profissional: nomes.join(' e '),
          preco: p.preco,
          sinal: sinalDoPacote(lista),
          telefone: soDigitos(dados.telefone),
          email: dados.email,
          expiraEm: Date.now() + C.regras.minutosParaPagar * 60000,
          pix: { copia: '00020126580014br.gov.bcb.pix0136DEMONSTRACAO-CONDESSA-' + codigo + '5204000053039865802BR5925CONDESSA BEAUTY STUDIO6009IPATINGA62070503***6304DEMO', qrBase64: null }
        };
        var m = todas(); m[codigo] = r; salvar(m);
        return esperar(publico(r), 700);
      },
      status: function (token) {
        var m = todas();
        var r = Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return x.token === token; })[0];
        if (!r) return falhar('Reserva não encontrada.');
        atualizar(r); salvar(m);
        return esperar(publico(r), 120);
      },
      liberar: function (token) {
        var m = todas();
        Object.keys(m).forEach(function (k) { if (m[k].token === token && m[k].status === 'aguardando') m[k].status = 'cancelada'; });
        salvar(m);
        return esperar({ ok: true }, 100);
      },
      simular: function (token) {
        var m = todas();
        Object.keys(m).forEach(function (k) { if (m[k].token === token && m[k].status === 'aguardando') m[k].status = 'confirmado'; });
        salvar(m);
        return esperar({ ok: true }, 300);
      },
      consultar: function (codigo, telefone) {
        var r = todas()[String(codigo || '').trim().toUpperCase()];
        if (!r || r.telefone !== soDigitos(telefone)) return falhar('Não encontramos um agendamento com esse código e WhatsApp.');
        return esperar(publico(atualizar(r)), 400);
      }
    };
  };

  /* ---------- Telas e navegação ---------- */

  var PASSOS = {
    servicos: { titulo: 'Escolha os procedimentos', passo: 1 },
    horario: { titulo: 'Dia e horário', passo: 2 },
    dados: { titulo: 'Seus dados', passo: 3 },
    pagamento: { titulo: 'Pagamento', passo: 4, texto: 'Último passo' },
    consulta: { titulo: 'Meu horário', passo: 0, texto: 'Consulte pelo código' }
  };
  var telaAtual = 'inicio';

  var podeIr = function (tela) {
    if (tela === 'horario') return est.servicos.length > 0;
    if (tela === 'dados') return !!(est.servicos.length && est.data && est.hora);
    if (tela === 'pagamento') return !!(est.reserva && est.reserva.status === 'aguardando');
    if (tela === 'confirmado') return !!est.reserva;
    return true;
  };

  var ir = function (tela, opcoes) {
    opcoes = opcoes || {};
    if (!podeIr(tela)) tela = est.servicos.length ? (tela === 'dados' ? 'horario' : 'servicos') : 'inicio';
    if (tela !== 'pagamento') pararPix();
    telaAtual = tela;

    $$('[data-tela]').forEach(function (s) { s.hidden = s.getAttribute('data-tela') !== tela; });

    var cfg = PASSOS[tela];
    $('#cab').hidden = !cfg;
    if (cfg) {
      $('#cab-titulo').textContent = cfg.titulo;
      $('#cab-passo').textContent = cfg.texto || 'Passo ' + cfg.passo + ' de 3';
      $('#progresso').hidden = !cfg.passo;
      $$('#progresso span').forEach(function (b, i) { b.classList.toggle('is-feito', i < cfg.passo); });
    }

    if (tela === 'servicos') montarServicos();
    if (tela === 'horario') montarHorario();
    if (tela === 'dados') montarDados();
    if (tela === 'pagamento') montarPix();
    if (tela === 'confirmado') montarFim();
    atualizarBarra();

    if (opcoes.push !== false) {
      var url = location.pathname + location.search;
      if (opcoes.substituir) history.replaceState({ tela: tela }, '', url);
      else history.pushState({ tela: tela }, '', url);
    }
    window.scrollTo(0, 0);
    var foco = $('[data-tela="' + tela + '"]');
    if (foco && opcoes.focar !== false) {
      var titulo = cfg ? $('#cab-titulo') : foco.querySelector('.titulo');
      if (titulo) { titulo.setAttribute('tabindex', '-1'); titulo.focus({ preventScroll: true }); }
    }
  };

  window.addEventListener('popstate', function (ev) {
    var tela = ev.state && ev.state.tela ? ev.state.tela : 'inicio';
    // voltar a partir do Pix ou da confirmação nunca reabre um Pix antigo
    if (tela === 'pagamento' && (!est.reserva || est.reserva.status !== 'aguardando')) tela = est.reserva ? 'confirmado' : 'horario';
    // depois de confirmar, voltar leva ao início de um novo agendamento
    if (telaAtual === 'confirmado') { est.reserva = null; est.hora = null; tela = 'inicio'; }
    ir(tela, { push: false });
  });

  $('#voltar').addEventListener('click', function () {
    if (telaAtual === 'pagamento') { cancelarPix(); return; }
    var anterior = { servicos: 'inicio', horario: 'servicos', dados: 'horario', consulta: 'inicio' }[telaAtual] || 'inicio';
    ir(anterior);
  });
  $('#fechar').addEventListener('click', function () {
    if (telaAtual === 'pagamento') { cancelarPix(); return; }
    ir('inicio');
  });
  $$('[data-ir]').forEach(function (b) {
    b.addEventListener('click', function () { ir(b.getAttribute('data-ir')); });
  });

  /* ---------- Barra fixa ---------- */

  var acaoBarra = null;
  var avisoBarra = null;
  var atualizarBarra = function () {
    var barra = $('#barra');
    var titulo = $('#barra-titulo'), sub = $('#barra-sub'), botao = $('#barra-botao');
    var p = pacote(est.servicos);
    acaoBarra = null;
    if (telaAtual === 'servicos') {
      titulo.textContent = p.nome;
      sub.textContent = est.servicos.length ? duracao(p.minutos) + ' · ' + moeda(p.preco) : 'Escolha um ou mais para continuar';
      botao.textContent = 'Continuar';
      botao.disabled = !est.servicos.length;
      acaoBarra = function () { ir('horario'); };
    } else if (telaAtual === 'horario') {
      titulo.textContent = est.hora ? diaLongo(est.data) + ' · ' + est.hora : 'Escolha um horário';
      sub.textContent = est.hora && !multiplo() ? (nomeProf(est.prof) || 'Qualquer profissional') : p.nome + ' · ' + duracao(p.minutos);
      botao.textContent = 'Continuar';
      botao.disabled = !est.hora;
      acaoBarra = function () { ir('dados'); };
    } else if (telaAtual === 'dados') {
      var inteiro = sinalDoPacote(est.servicos) >= p.preco;
      titulo.textContent = (inteiro ? 'Pix ' : 'Sinal ') + moedaCheia(sinalDoPacote(est.servicos));
      sub.textContent = inteiro ? 'Valor pago inteiro agora' : 'Total ' + moeda(p.preco) + ' · o resto no Studio';
      botao.textContent = 'Ir para o Pix';
      botao.disabled = false;
      acaoBarra = enviarDados;
    } else {
      barra.hidden = true;
      return;
    }
    barra.hidden = false;
  };
  $('#barra-botao').addEventListener('click', function () { if (acaoBarra) acaoBarra(); });

  var avisarNaBarra = function (texto) {
    var sub = $('#barra-sub');
    sub.textContent = texto;
    sub.classList.add('is-aviso');
    clearTimeout(avisoBarra);
    avisoBarra = setTimeout(function () { sub.classList.remove('is-aviso'); atualizarBarra(); }, 2600);
  };

  /* ---------- Início ---------- */

  var montarInicio = function () {
    var av = $('#avatares');
    av.textContent = '';
    C.categorias.slice(0, 4).forEach(function (c) {
      av.appendChild(h('img', { src: c.img, alt: '', width: 34, height: 34, loading: 'lazy' }));
    });
    av.appendChild(h('span', { texto: '+' + Math.max(0, C.servicos.filter(function (s) { return s.modo !== 'oculto'; }).length - 4) }));
    $('#politica').textContent = C.regras.politica;
  };

  /* ---------- Passo 1 · Procedimentos ---------- */

  var montarServicos = function () {
    var chips = $('#chips-categoria');
    if (!chips.childNodes.length) {
      var todas = [{ id: 'todos', nome: 'Todos' }].concat(C.categorias);
      todas.forEach(function (c) {
        chips.appendChild(h('button.ag-chip', {
          type: 'button', role: 'tab', 'data-cat': c.id,
          onclick: function () { est.cat = c.id; desenharGrade(); marcarChips(); }
        }, [c.nome]));
      });
    }
    marcarChips();
    desenharGrade();
  };

  var marcarChips = function () {
    $$('#chips-categoria .ag-chip').forEach(function (b) {
      var ativo = b.getAttribute('data-cat') === est.cat;
      b.setAttribute('aria-selected', ativo ? 'true' : 'false');
      if (ativo && b.scrollIntoView && telaAtual === 'servicos') b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  };

  var ICONE_MAIS = '<svg class="mais" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><svg class="ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  var posicaoNaLista = function (id) {
    for (var i = 0; i < est.servicos.length; i++) if (est.servicos[i].id === id) return i;
    return -1;
  };

  var desenharGrade = function () {
    var grade = $('#grade-servicos');
    grade.textContent = '';
    C.servicos.filter(function (s) { return s.modo !== 'oculto' && (est.cat === 'todos' || s.cat === est.cat); }).forEach(function (s) {
      var online = s.modo === 'online';
      var marca = h('span.ag-serv__marca', { 'aria-hidden': 'true' });
      marca.innerHTML = ICONE_MAIS; // ícone fixo, sem dados externos
      var cat = categoria(s.cat);
      var como = s.modo === 'avaliacao' ? 'Com avaliação' : 'Pelo WhatsApp';
      var valor = valorServico(s);
      var attrs = {
        type: 'button',
        'data-id': s.id,
        'aria-label': nomeServico(s) + ', ' + valor.replace(' · ', ', ') + (online ? '' : ', ' + como.toLowerCase()),
        onclick: function () { if (online) escolherServico(s); else abrirOrientacao(s); }
      };
      if (online) attrs['aria-pressed'] = posicaoNaLista(s.id) >= 0 ? 'true' : 'false';
      else attrs['aria-haspopup'] = 'dialog';
      var b = h('button.ag-serv' + (online ? '' : '.ag-serv--guiado'), attrs, [
        h('span.ag-serv__img', null, [
          h('img', { src: s.img, alt: '', width: 360, height: 450, loading: 'lazy', decoding: 'async' }),
          est.cat === 'todos' && cat ? h('span.ag-serv__tag', { texto: cat.nome }) : null,
          h('span.ag-serv__ordem', { 'aria-hidden': 'true' }),
          online ? marca : h('span.ag-serv__como', { texto: como })
        ]),
        h('span.ag-serv__nome', { texto: s.nome }),
        s.sub ? h('span.ag-serv__sub', { texto: s.sub }) : null,
        h('span.ag-serv__info', { texto: valor })
      ]);
      grade.appendChild(b);
    });
    marcarEscolhidos();
  };

  // marca os escolhidos e mostra a ordem (1º, 2º…) quando há mais de um
  var marcarEscolhidos = function () {
    $$('#grade-servicos .ag-serv[aria-pressed]').forEach(function (b) {
      var pos = posicaoNaLista(b.getAttribute('data-id'));
      b.setAttribute('aria-pressed', pos >= 0 ? 'true' : 'false');
      var ordem = $('.ag-serv__ordem', b);
      ordem.textContent = pos >= 0 && multiplo() ? (pos + 1) + 'º' : '';
    });
  };

  var escolherServico = function (s) {
    var pos = posicaoNaLista(s.id);
    if (pos >= 0) {
      est.servicos.splice(pos, 1);
    } else {
      if (est.servicos.length >= MAX_SERVICOS) {
        avisarNaBarra('Até ' + MAX_SERVICOS + ' procedimentos por agendamento');
        return;
      }
      est.servicos.push(s);
    }
    est.hora = null;
    if (multiplo()) est.prof = null;
    marcarEscolhidos();
    atualizarBarra();
  };

  /* ---------- Procedimentos que não entram direto na agenda ---------- */

  var linkZap = function (texto) {
    return 'https://api.whatsapp.com/send?phone=' + C.estudio.whatsapp + '&text=' + encodeURIComponent(texto);
  };

  var abrirOrientacao = function (s) {
    var d = $('#orientacao');
    var nome = nomeServico(s);
    var comAvaliacao = s.modo === 'avaliacao' && C.avaliacao;
    var agendavel = comAvaliacao && avaliacaoAgendavel();
    var curso = s.cat === 'cursos';
    var noiva = s.cat === 'noivas';
    $('#ori-sobre').textContent = comAvaliacao ? 'Começa com uma avaliação' : curso ? 'Curso · pelo WhatsApp' : noiva ? 'Pacote de noiva' : 'Atendimento pelo WhatsApp';
    $('#ori-titulo').textContent = nome;
    $('#ori-img').src = s.img;
    var txt = $('#ori-txt');
    var acoes = $('#ori-acoes');
    txt.textContent = '';
    acoes.textContent = '';
    if (s.desc) txt.appendChild(h('p.ag-ori__desc', { texto: s.desc }));
    if (comAvaliacao) {
      txt.appendChild(h('p', { texto: 'Antes deste procedimento, a profissional avalia o seu caso de perto e indica o melhor caminho para você.' }));
      txt.appendChild(h('p.ag-ori__valor', null, [
        h('b', { texto: 'Avaliação · ' + moeda(C.avaliacao.preco) + ' · ' + duracao(C.avaliacao.minutos) }),
        h('span', { texto: C.avaliacao.abate
          ? 'Se você fizer o procedimento, o valor pago na avaliação é abatido do total.'
          : 'O valor da avaliação é pago à parte do procedimento.' })
      ]));
      if (agendavel) {
        acoes.appendChild(h('button.botao', { type: 'button', texto: 'Agendar avaliação', onclick: function () {
          d.close();
          est.servicos = [avaliacaoPara(s)];
          est.hora = null;
          est.prof = null;
          ir('horario');
        } }));
      }
      acoes.appendChild(h('a.botao' + (agendavel ? '.botao--linha' : ''), {
        href: linkZap('Olá! Vim pelo site e quero ' + (agendavel ? 'saber mais sobre' : 'agendar uma avaliação para') + ': ' + nome + '.'),
        target: '_blank', rel: 'noopener', texto: agendavel ? 'Falar no WhatsApp' : 'Agendar avaliação pelo WhatsApp'
      }));
    } else if (curso) {
      txt.appendChild(h('p', { texto: 'Inclui coffee break, material, apostila, certificado e 3 meses de assessoria pelo WhatsApp. Datas, vagas e valores são combinados direto com a equipe.' }));
      acoes.appendChild(h('a.botao', { href: linkZap('Olá! Vim pelo site e quero saber sobre o curso de ' + nome + '.'), target: '_blank', rel: 'noopener', texto: 'Quero saber do curso' }));
    } else if (noiva) {
      if (!s.semPreco) txt.appendChild(h('p.ag-ori__valor', null, [h('b', { texto: valorServico(s) }), h('span', { texto: 'A data é reservada com contrato, combinado pelo WhatsApp.' })]));
      else txt.appendChild(h('p', { texto: 'A data é reservada com contrato, combinado pelo WhatsApp.' }));
      acoes.appendChild(h('a.botao', { href: linkZap('Olá! Vim pelo site e quero saber sobre: ' + nome + '.'), target: '_blank', rel: 'noopener', texto: 'Falar sobre o meu casamento' }));
    } else {
      txt.appendChild(h('p', { texto: 'Este procedimento é combinado direto com a equipe: cada caso pede um tempo e um cuidado diferentes. Chame no WhatsApp e a gente encontra o melhor horário para você.' }));
      acoes.appendChild(h('a.botao', { href: linkZap('Olá! Vim pelo site e quero agendar: ' + nome + '.'), target: '_blank', rel: 'noopener', texto: 'Chamar no WhatsApp' }));
    }
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  };

  (function () {
    var d = $('#orientacao');
    if (!d) return;
    $('#ori-fechar').addEventListener('click', function () { d.close(); });
    d.addEventListener('click', function (ev) { if (ev.target === d) d.close(); });
  })();

  /* ---------- Passo 2 · Dia e horário ---------- */

  var diasDisponiveis = function () {
    var lista = [];
    var hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    for (var i = 0; i < C.regras.diasAFrente; i++) {
      var d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
      var fechado = api.modo === 'demo' && C.demo.fechadoDiasSemana.indexOf(d.getDay()) >= 0;
      lista.push({ iso: isoDia(d), d: d, fechado: fechado });
    }
    return lista;
  };

  var montarEscolhidos = function () {
    var box = $('#escolhido-servico');
    var lista = est.servicos;
    var p = pacote(lista);
    box.textContent = '';
    box.classList.toggle('is-varios', lista.length > 1);
    box.appendChild(h('img', { src: lista[0].img, alt: '', width: 54, height: 62 }));
    var txt = h('div', null, [h('b', { texto: p.nome }), h('span', { texto: duracao(p.minutos) + ' · ' + moeda(p.preco) })]);
    if (lista.length > 1) {
      var ol = h('ol.ag-escolhido__lista');
      lista.forEach(function (s) { ol.appendChild(h('li', { texto: nomeServico(s) })); });
      txt.appendChild(ol);
    }
    box.appendChild(txt);
    box.appendChild(h('button.ag-link', { type: 'button', texto: 'Trocar', onclick: function () { ir('servicos'); } }));
    var aviso = $('#aviso-servico');
    if (aviso) aviso.remove();
    var avisos = [];
    lista.forEach(function (s) { if (s.aviso && avisos.indexOf(s.aviso) < 0) avisos.push(s.aviso); });
    if (lista.length > 1) avisos.unshift('Cada procedimento é feito por quem é responsável por ele, um depois do outro, a partir do horário que você escolher. Cada um ocupa o próprio tempo na agenda.');
    if (avisos.length) box.insertAdjacentElement('afterend', h('p.ag-aviso', { id: 'aviso-servico', texto: avisos.join(' ') }));
  };

  var montarHorario = function () {
    montarEscolhidos();
    var dias = diasDisponiveis();
    if (!est.data || !dias.some(function (x) { return x.iso === est.data && !x.fechado; })) {
      var primeiro = dias.filter(function (x) { return !x.fechado; })[0];
      est.data = primeiro ? primeiro.iso : null;
    }
    est.semana = semanaDe(est.data);
    $('#horarios').style.minHeight = ''; // nova visita à tela: altura volta ao natural
    $('#profissionais').textContent = '';
    desenharDias();
    carregarHorarios();
  };

  /* Dia, por semana: cada semana começa hoje (nunca aparece dia que já passou).
     Semana 0 = hoje + 6 dias; semana 1 = os 7 dias seguintes; e assim por diante
     até o fim da agenda aberta (regras.diasAFrente). As setas trocam a semana. */
  var POR_SEMANA = 7;

  var semanaDe = function (iso) {
    var dias = diasDisponiveis();
    for (var i = 0; i < dias.length; i++) if (dias[i].iso === iso) return Math.floor(i / POR_SEMANA);
    return 0;
  };
  var totalSemanas = function () { return Math.ceil(diasDisponiveis().length / POR_SEMANA); };

  var desenharDias = function () {
    var alvo = $('#dias');
    alvo.textContent = '';
    var bloco = diasDisponiveis().slice(est.semana * POR_SEMANA, (est.semana + 1) * POR_SEMANA);
    if (!bloco.length) return;
    var a = bloco[0].d, b = bloco[bloco.length - 1].d;
    var faixaTxt = bloco.length === 1
      ? a.getDate() + ' de ' + MESES_LONGOS[a.getMonth()]
      : a.getMonth() === b.getMonth()
      ? a.getDate() + ' a ' + b.getDate() + ' de ' + MESES_LONGOS[b.getMonth()]
      : a.getDate() + ' ' + MESES[a.getMonth()] + ' a ' + b.getDate() + ' ' + MESES[b.getMonth()];
    $('#mes-nome').textContent = est.semana === 0 ? 'Esta semana · ' + faixaTxt : faixaTxt;
    $('#mes-ant').disabled = est.semana <= 0;
    $('#mes-prox').disabled = est.semana >= totalSemanas() - 1;

    var hojeIso = isoDia(new Date());
    var grade = h('div.ag-semana');
    bloco.forEach(function (x) {
      var hoje = x.iso === hojeIso;
      grade.appendChild(h('button.ag-dia' + (hoje ? '.is-hoje' : ''), {
        type: 'button', 'data-dia': x.iso, disabled: x.fechado,
        'aria-pressed': x.iso === est.data ? 'true' : 'false',
        'aria-label': diaLongo(x.iso) + (hoje ? ', hoje' : '') + (x.fechado ? ', fechado' : ''),
        onclick: function () { escolherDia(x.iso); }
      }, [
        h('small', { texto: hoje ? 'hoje' : SEMANA[x.d.getDay()] }),
        h('b', { texto: String(x.d.getDate()) }),
        h('small', { texto: MESES[x.d.getMonth()] })
      ]));
    });
    alvo.appendChild(grade);
  };

  var trocarSemana = function (passo) {
    var nova = est.semana + passo;
    if (nova < 0 || nova >= totalSemanas()) return;
    est.semana = nova;
    // abre a semana já no primeiro dia livre dela
    var livre = diasDisponiveis().slice(nova * POR_SEMANA, (nova + 1) * POR_SEMANA).filter(function (x) { return !x.fechado; })[0];
    if (livre) escolherDia(livre.iso);
    else desenharDias();
  };
  $('#mes-ant').addEventListener('click', function () { trocarSemana(-1); });
  $('#mes-prox').addEventListener('click', function () { trocarSemana(1); });

  var escolherDia = function (iso) {
    var tinhaFoco = $('#dias').contains(document.activeElement);
    est.semana = semanaDe(iso);
    var mesmo = est.data === iso;
    est.data = iso;
    desenharDias();
    if (tinhaFoco) {
      var b = $('#dias [data-dia="' + iso + '"]');
      if (b) b.focus({ preventScroll: true });
    }
    if (mesmo) return;
    est.hora = null;
    carregarHorarios();
    atualizarBarra();
  };

  var nomeProf = function (id) {
    if (id === null || id === undefined || !est.agenda) return '';
    var p = est.agenda.profissionais.filter(function (x) { return String(x.id) === String(id); })[0];
    return p ? p.nome : '';
  };

  var travarAltura = function () {
    var alvo = $('#horarios');
    alvo.style.minHeight = Math.max(160, alvo.offsetHeight, parseFloat(alvo.style.minHeight) || 0) + 'px';
  };

  var carregarHorarios = function () {
    var alvo = $('#horarios');
    var chave = chaveAgenda(est.servicos, est.data);
    // Trocar de dia não pode encolher a página (o navegador puxaria a rolagem para
    // cima): a área de horários guarda a maior altura já usada nesta tela e as
    // profissionais continuam na tela até os horários novos chegarem.
    travarAltura();
    alvo.textContent = '';
    if (!est.data) { alvo.appendChild(h('div.ag-vazio', { texto: 'Sem dias disponíveis por enquanto.' })); return; }
    var esqueleto = h('div.ag-carregando', { 'aria-label': 'Carregando horários' });
    for (var i = 0; i < 8; i++) esqueleto.appendChild(h('span'));
    alvo.appendChild(esqueleto);

    var pedido = cacheHorarios[chave] || api.horarios(est.servicos.slice(), est.data);
    cacheHorarios[chave] = pedido;
    pedido.then(function (agenda) {
      if (chave !== chaveAgenda(est.servicos, est.data) || telaAtual !== 'horario') return;
      est.agenda = agenda;
      desenharProfissionais();
      desenharHorarios();
    }).catch(function (e) {
      delete cacheHorarios[chave];
      if (chave !== chaveAgenda(est.servicos, est.data)) return;
      alvo.textContent = '';
      alvo.appendChild(h('div.ag-vazio', null, [
        h('p', { texto: e.message }),
        h('button.ag-link', { type: 'button', texto: 'Tentar de novo', onclick: carregarHorarios })
      ]));
    });
  };

  var desenharProfissionais = function () {
    var box = $('#profissionais');
    var titulo = box.previousElementSibling;
    box.textContent = '';
    var quem = $('#quem-atende');
    if (!quem) {
      quem = h('ul.ag-quem', { id: 'quem-atende' });
      box.insertAdjacentElement('afterend', quem);
    }
    quem.textContent = '';
    quem.hidden = !multiplo();
    // com vários procedimentos, cada um fica com quem é responsável por ele
    if (multiplo()) {
      box.hidden = true;
      titulo.hidden = false;
      est.servicos.forEach(function (s, i) {
        var ids = (est.agenda.responsaveis && est.agenda.responsaveis[s.id]) || [];
        if (!ids.length) {
          est.agenda.horarios.forEach(function (x) {
            var etapa = x.plano && x.plano[i];
            if (etapa) etapa.profissionais.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
          });
        }
        var nomes = ids.map(nomeProf).filter(Boolean);
        quem.appendChild(h('li', null, [
          h('span', { texto: nomeServico(s) }),
          h('b', { texto: nomes.length ? nomes.join(' ou ') : 'a equipe' })
        ]));
      });
      return;
    }
    var comHorario = {};
    est.agenda.horarios.forEach(function (x) { x.profissionais.forEach(function (id) { comHorario[id] = true; }); });
    var profs = est.agenda.profissionais.filter(function (p) { return comHorario[p.id]; });
    if (est.prof && !comHorario[est.prof]) est.prof = null;
    [{ id: null, nome: 'Qualquer profissional' }].concat(profs).forEach(function (p) {
      box.appendChild(h('button.ag-chip', {
        type: 'button', role: 'radio',
        'aria-checked': String(p.id === null ? est.prof === null : String(est.prof) === String(p.id)),
        onclick: function () {
          est.prof = p.id;
          if (est.hora && !horaServe(est.hora)) est.hora = null;
          travarAltura();
          desenharProfissionais();
          desenharHorarios();
          atualizarBarra();
        }
      }, [p.id === null ? null : h('span.ag-chip__ini', { 'aria-hidden': 'true', texto: p.nome.charAt(0) }), p.nome]));
    });
    titulo.hidden = profs.length < 1;
    box.hidden = profs.length < 1;
  };

  var horariosVisiveis = function () {
    return est.agenda.horarios.filter(function (x) {
      return multiplo() || !est.prof || x.profissionais.some(function (id) { return String(id) === String(est.prof); });
    });
  };
  var horaServe = function (hr) { return horariosVisiveis().some(function (x) { return x.hora === hr; }); };
  var slotEscolhido = function () {
    if (!est.agenda || !est.hora) return null;
    return est.agenda.horarios.filter(function (x) { return x.hora === est.hora; })[0] || null;
  };

  var desenharHorarios = function () {
    var alvo = $('#horarios');
    alvo.textContent = '';
    var lista = horariosVisiveis();
    if (!lista.length) {
      var proximo = diasDisponiveis().filter(function (x) { return !x.fechado && x.iso > est.data; })[0];
      var motivo = multiplo() ? ' para esses procedimentos em sequência' : est.prof ? ' com ' + nomeProf(est.prof) : '';
      alvo.appendChild(h('div.ag-vazio', null, [
        h('p', { texto: 'Sem horários livres neste dia' + motivo + '.' }),
        proximo ? h('button.ag-link', { type: 'button', texto: 'Ver ' + diaLongo(proximo.iso).toLowerCase(), onclick: function () { escolherDia(proximo.iso); } }) : null
      ]));
      return;
    }
    var turnos = [
      { nome: 'Manhã', ate: 12 * 60 },
      { nome: 'Tarde', ate: 18 * 60 },
      { nome: 'Noite', ate: 24 * 60 }
    ];
    var de = 0;
    turnos.forEach(function (t) {
      var doTurno = lista.filter(function (x) { var m = minutos(x.hora); return m >= de && m < t.ate; });
      de = t.ate;
      if (!doTurno.length) return;
      var grade = h('div.ag-turno__grade');
      doTurno.forEach(function (x) {
        grade.appendChild(h('button.ag-hora', {
          type: 'button', 'aria-pressed': x.hora === est.hora ? 'true' : 'false', texto: x.hora,
          'aria-label': x.hora + (multiplo() ? ' até ' + hhmm(minutos(x.hora) + pacote(est.servicos).minutos) : ''),
          onclick: function () {
            est.hora = x.hora;
            $$('.ag-hora', alvo).forEach(function (b) { b.setAttribute('aria-pressed', b.textContent === x.hora ? 'true' : 'false'); });
            desenharPlano();
            atualizarBarra();
          }
        }));
      });
      alvo.appendChild(h('div.ag-turno', null, [h('h4', { texto: t.nome }), grade]));
    });
    desenharPlano();
  };

  /* Com vários procedimentos e um horário escolhido: mostra como fica o dia,
     procedimento por procedimento, com o horário e quem atende cada um. */
  var desenharPlano = function () {
    var alvo = $('#horarios');
    var velho = $('#plano-previa', alvo);
    if (velho) velho.remove();
    var slot = slotEscolhido();
    if (!multiplo() || !slot || !slot.plano) return;
    var ol = h('ol.ag-plano__lista');
    slot.plano.forEach(function (e) {
      var s = servicoPorId(e.servico);
      ol.appendChild(h('li', null, [
        h('span.ag-plano__hora', { texto: e.hora + '–' + hhmm(minutos(e.hora) + e.minutos) }),
        h('span', null, [h('b', { texto: s ? nomeServico(s) : e.servico }), h('small', { texto: 'com ' + (nomeProf(e.profissionalId) || 'a equipe') })])
      ]));
    });
    alvo.appendChild(h('div.ag-plano', { id: 'plano-previa' }, [h('p.ag-rotulo', { texto: 'Como fica o seu horário' }), ol]));
  };

  /* ---------- Resumo (dados, Pix, confirmação, consulta) ---------- */

  // Prévia da reserva a partir do que está escolhido na tela.
  var previa = function () {
    var slot = slotEscolhido();
    var plano = slot && slot.plano ? slot.plano : [];
    var t = minutos(est.hora);
    var itens = est.servicos.map(function (s, i) {
      var etapa = plano[i];
      var profId = !multiplo() ? est.prof : etapa ? etapa.profissionalId : null;
      var item = { servico: s.id, hora: etapa ? etapa.hora : hhmm(t), minutos: s.minutos, profissionalId: profId, profissional: nomeProf(profId), preco: s.preco };
      t += s.minutos;
      return item;
    });
    var p = pacote(est.servicos);
    return { servicos: p.ids, itens: itens, data: est.data, hora: est.hora, minutos: p.minutos, preco: p.preco, sinal: sinalDoPacote(est.servicos) };
  };

  var itensDe = function (r) {
    if (r.itens && r.itens.length) return r.itens;
    var s = servicosDe(r)[0];
    return s ? [{ servico: s.id, hora: r.hora, minutos: s.minutos, profissional: r.profissional, preco: s.preco }] : [];
  };

  var linhasResumo = function (r) {
    var itens = itensDe(r);
    var total = r.minutos || itens.reduce(function (n, i) { return n + i.minutos; }, 0);
    var preco = r.preco !== undefined ? r.preco : itens.reduce(function (n, i) { return n + i.preco; }, 0);
    var linhas = [];
    if (r.codigo) linhas.push(['Código', r.codigo]);
    linhas.push(['Quando', diaLongo(r.data) + ' · ' + r.hora + '–' + hhmm(minutos(r.hora) + total)]);
    if (itens.length === 1) {
      linhas.push(['Com', itens[0].profissional || 'Qualquer profissional']);
    } else {
      itens.forEach(function (i) {
        var s = servicoPorId(i.servico);
        linhas.push([(s ? nomeServico(s) : i.servico), i.hora + (i.profissional ? ' · ' + i.profissional : '')]);
      });
    }
    linhas.push(['Total', moeda(preco)]);
    linhas.push(['Sinal via Pix', moedaCheia(r.sinal !== undefined ? r.sinal : sinalDe(preco))]);
    return h('dl.ag-resumo__linhas', null, linhas.map(function (l) {
      return h('div', { class: l[0] === 'Sinal via Pix' ? 'is-destaque' : null }, [h('dt', { texto: l[0] }), h('dd', { texto: l[1] })]);
    }));
  };

  var STATUS = {
    aguardando: ['Aguardando o Pix', 'ag-status ag-status--espera'],
    confirmado: ['Confirmado', 'ag-status'],
    expirada: ['Pix não pago a tempo', 'ag-status ag-status--alerta'],
    cancelada: ['Cancelado', 'ag-status ag-status--alerta'],
    conflito: ['Pago · a equipe vai te chamar', 'ag-status ag-status--alerta']
  };

  var cartaoResumo = function (alvo, r, comStatus) {
    var lista = servicosDe(r);
    var p = pacote(lista);
    alvo.textContent = '';
    var st = STATUS[r.status] || STATUS.aguardando;
    var cats = [];
    lista.forEach(function (s) { var c = categoria(s.cat); if (c && cats.indexOf(c.nome) < 0) cats.push(c.nome); });
    alvo.appendChild(h('div.ag-resumo__topo', null, [
      lista[0] ? h('img', { src: lista[0].img, alt: '', width: 70, height: 80 }) : null,
      h('div', null, [
        h('p.sobre', { texto: cats.join(' · ') || 'Studio' }),
        h('h3.titulo', { texto: p.nome }),
        lista.length > 1 ? h('p.ag-resumo__nomes', { texto: p.nomes }) : null,
        comStatus ? h('span', { class: st[1], texto: st[0] }) : null
      ])
    ]));
    alvo.appendChild(linhasResumo(r));
  };

  /* ---------- Passo 3 · Seus dados ---------- */

  var montarDados = function () {
    cartaoResumo($('#resumo'), previa());
    var salvo = ler('condessa-agenda-cliente');
    var f = $('#form-dados');
    if (salvo) ['nome', 'telefone', 'email'].forEach(function (k) { if (!f[k].value && salvo[k]) f[k].value = salvo[k]; });
    $('#erro-dados').hidden = true;
  };

  var formTel = function (input) {
    input.addEventListener('input', function () {
      var pos = input.value.length;
      input.value = mascaraTel(input.value);
      if (document.activeElement === input && pos === input.value.length) input.setSelectionRange(pos, pos);
    });
  };
  formTel($('#form-dados').telefone);
  formTel($('#form-consulta').telefone);

  var validar = function (f) {
    var erro = null, campo = null;
    var marcar = function (el, ok) { el.setAttribute('aria-invalid', ok ? 'false' : 'true'); if (!ok && !campo) campo = el; };
    var nome = f.nome.value.trim();
    var tel = soDigitos(f.telefone.value);
    var email = f.email.value.trim();
    marcar(f.nome, nome.length >= 3);
    marcar(f.telefone, tel.length === 10 || tel.length === 11);
    marcar(f.email, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email));
    if (campo === f.nome) erro = 'Digite o seu nome completo.';
    else if (campo === f.telefone) erro = 'Confira o WhatsApp com DDD.';
    else if (campo === f.email) erro = 'Confira o e-mail. Ele é usado para o comprovante do Pix.';
    else if (!f.aceite.checked) { erro = 'Para continuar, marque que concorda com o uso dos dados e com a política.'; campo = f.aceite; }
    return { erro: erro, campo: campo };
  };

  var enviando = false;
  var enviarDados = function () {
    if (enviando) return;
    var f = $('#form-dados');
    var v = validar(f);
    var caixa = $('#erro-dados');
    if (v.erro) {
      caixa.textContent = v.erro;
      caixa.hidden = false;
      v.campo.focus({ preventScroll: true });
      v.campo.scrollIntoView({ block: 'center', behavior: comFx() ? 'smooth' : 'auto' });
      return;
    }
    caixa.hidden = true;
    enviando = true;
    var botao = $('#barra-botao');
    botao.disabled = true;
    botao.textContent = 'Gerando o Pix…';
    var chave = chaveAgenda(est.servicos, est.data);
    var dados = {
      servicos: pacote(est.servicos).ids,
      data: est.data,
      hora: est.hora,
      profissionalId: multiplo() ? null : est.prof,
      nome: f.nome.value.trim(),
      telefone: soDigitos(f.telefone.value),
      email: f.email.value.trim(),
      obs: ((est.servicos[0].para ? 'Avaliação para ' + est.servicos[0].para + '. ' : '') + f.obs.value.trim()).slice(0, 300),
      aceite: true
    };
    guardar('condessa-agenda-cliente', { nome: dados.nome, telefone: f.telefone.value, email: dados.email });
    api.reservar(dados).then(function (r) {
      est.reserva = r;
      guardar('condessa-agenda-reserva', { token: r.token });
      delete cacheHorarios[chave];
      ir('pagamento');
    }).catch(function (e) {
      caixa.textContent = e.message;
      caixa.hidden = false;
      caixa.scrollIntoView({ block: 'center' });
      if (e.codigo === 'ocupado' || /ocupado/.test(e.message)) {
        delete cacheHorarios[chave];
        est.hora = null;
      }
    }).then(function () {
      enviando = false;
      atualizarBarra();
    });
  };
  $('#form-dados').addEventListener('submit', function (ev) { ev.preventDefault(); enviarDados(); });

  /* ---------- Pix ---------- */

  var relogio = null, consulta = null;

  var pararPix = function () {
    clearInterval(relogio); relogio = null;
    clearTimeout(consulta); consulta = null;
  };

  // QR ilustrativo da demonstração (não é um Pix válido).
  var qrDemo = function (texto) {
    var n = 29, x = 7;
    for (var i = 0; i < texto.length; i++) x = (x * 31 + texto.charCodeAt(i)) >>> 0;
    var bit = function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x & 1; };
    var quad = function (cx, cy) { return (cx < 8 && cy < 8) || (cx > n - 9 && cy < 8) || (cx < 8 && cy > n - 9); };
    var svg = '<svg viewBox="0 0 ' + n + ' ' + n + '" role="img" aria-label="QR de demonstração"><rect width="' + n + '" height="' + n + '" fill="#fff"/>';
    for (var yy = 0; yy < n; yy++) for (var xx = 0; xx < n; xx++) if (!quad(xx, yy) && bit()) svg += '<rect x="' + xx + '" y="' + yy + '" width="1" height="1" fill="#2a1c14"/>';
    [[0, 0], [n - 7, 0], [0, n - 7]].forEach(function (p) {
      svg += '<rect x="' + (p[0] + 0.5) + '" y="' + (p[1] + 0.5) + '" width="6" height="6" fill="none" stroke="#2a1c14"/>' +
        '<rect x="' + (p[0] + 2) + '" y="' + (p[1] + 2) + '" width="3" height="3" fill="#2a1c14"/>';
    });
    return svg + '</svg>';
  };

  var montarPix = function () {
    var r = est.reserva;
    var p = pacote(servicosDe(r));
    $('#pix-valor').textContent = moedaCheia(r.sinal);
    $('#pix-resumo').textContent = p.nome + ' · ' + diaLongo(r.data) + ', ' + r.hora + (r.profissional ? ' · com ' + r.profissional : '');
    var qr = $('#pix-qr');
    qr.textContent = '';
    if (r.pix && r.pix.qrBase64) qr.appendChild(h('img', { src: 'data:image/png;base64,' + r.pix.qrBase64, alt: 'QR Code do Pix', width: 232, height: 232 }));
    else qr.innerHTML = qrDemo(r.pix ? r.pix.copia : r.codigo); // SVG gerado aqui, sem dados de terceiros
    $('#pix-codigo').value = r.pix ? r.pix.copia : '';
    $('#pix-simular').hidden = api.modo !== 'demo';
    var st = $('#pix-status');
    st.classList.remove('is-alerta');
    st.querySelector('span:last-child').firstChild.textContent = 'Aguardando o pagamento… ';

    pararPix();
    var verificar = function () {
      clearTimeout(consulta);
      api.status(r.token).then(function (atual) {
        if (telaAtual !== 'pagamento') return;
        Object.assign(est.reserva, atual);
        if (atual.status === 'confirmado' || atual.status === 'conflito') {
          guardar('condessa-agenda-reserva', null);
          ir('confirmado', { substituir: true });
        } else if (atual.status === 'expirada' || atual.status === 'cancelada') {
          pixExpirado();
        } else {
          consulta = setTimeout(verificar, api.modo === 'demo' ? 1500 : 4000);
        }
      }).catch(function () {
        if (telaAtual === 'pagamento') consulta = setTimeout(verificar, 6000);
      });
    };
    var tick = function () {
      var resta = Math.max(0, Math.round((r.expiraEm - Date.now()) / 1000));
      $('#pix-tempo').textContent = doisDig(Math.floor(resta / 60)) + ':' + doisDig(resta % 60);
      st.classList.toggle('is-alerta', resta < 120);
      if (resta <= 0) {
        clearInterval(relogio);
        verificar();
      }
    };
    tick();
    relogio = setInterval(tick, 1000);
    consulta = setTimeout(verificar, 2500);
  };

  var esquecerAgendaDa = function (r) {
    if (r) delete cacheHorarios[chaveAgenda(servicosDe(r), r.data)];
  };

  var pixExpirado = function () {
    pararPix();
    guardar('condessa-agenda-reserva', null);
    var st = $('#pix-status');
    st.classList.add('is-alerta');
    st.querySelector('span:last-child').firstChild.textContent = 'O tempo para pagar acabou. ';
    $('#pix-tempo').textContent = '00:00';
    est.reserva.status = 'expirada';
    est.hora = null;
    esquecerAgendaDa(est.reserva);
  };

  var cancelarPix = function () {
    var r = est.reserva;
    pararPix();
    if (r && r.status === 'aguardando') {
      api.liberar(r.token).catch(function () { /* expira sozinha */ });
      r.status = 'cancelada';
    }
    guardar('condessa-agenda-reserva', null);
    est.hora = null;
    esquecerAgendaDa(r);
    ir('horario');
  };

  $('#pix-copiar').addEventListener('click', function () {
    var campo = $('#pix-codigo');
    var botao = this;
    var ok = function () { botao.textContent = 'Copiado'; setTimeout(function () { botao.textContent = 'Copiar'; }, 2200); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(campo.value).then(ok, function () { campo.select(); });
    else { campo.select(); try { document.execCommand('copy'); ok(); } catch (e) { /* o código fica selecionado */ } }
  });
  $('#pix-cancelar').addEventListener('click', cancelarPix);
  $('#pix-simular').addEventListener('click', function () {
    if (api.simular && est.reserva) api.simular(est.reserva.token);
  });

  /* ---------- Confirmado ---------- */

  var montarFim = function () {
    var r = est.reserva;
    var tela = $('[data-tela="confirmado"]');
    var conflito = r.status === 'conflito';
    tela.classList.toggle('is-alerta', conflito);
    $('#fim-sobre').textContent = conflito ? 'Pagamento recebido' : 'Horário confirmado';
    $('#fim-titulo').textContent = conflito ? 'Quase lá.' : 'Te esperamos no Studio.';
    $('#fim-lead').textContent = conflito
      ? 'O sinal chegou, mas o horário foi ocupado no mesmo instante. A equipe vai te chamar no WhatsApp para acertar outro horário ou devolver o valor.'
      : 'O sinal foi recebido e o horário já está na agenda do Studio. Guarde o código para consultar depois.';
    cartaoResumo($('#fim-resumo'), r, true);
    $('#fim-calendario').hidden = conflito;
    $('#fim-zap').href = 'https://api.whatsapp.com/send?phone=' + C.estudio.whatsapp + '&text=' +
      encodeURIComponent('Olá! Agendei pelo site: ' + pacote(servicosDe(r)).nomes + ', ' + diaLongo(r.data) + ' às ' + r.hora + '. Código ' + r.codigo + '.');
  };

  $('#fim-calendario').addEventListener('click', function () {
    var r = est.reserva;
    var p = pacote(servicosDe(r));
    var ini = deIso(r.data);
    ini.setHours(+r.hora.slice(0, 2), +r.hora.slice(3, 5), 0, 0);
    var fim = new Date(ini.getTime() + (r.minutos || p.minutos) * 60000);
    var f = function (d) { return d.getFullYear() + doisDig(d.getMonth() + 1) + doisDig(d.getDate()) + 'T' + doisDig(d.getHours()) + doisDig(d.getMinutes()) + '00'; };
    var utc = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var esc = function (t) { return String(t).replace(/([,;\\])/g, '\\$1'); };
    var detalhes = itensDe(r).map(function (i) {
      var s = servicoPorId(i.servico);
      return (s ? nomeServico(s) : i.servico) + ' às ' + i.hora + (i.profissional ? ' com ' + i.profissional : '');
    }).join(' / ');
    var ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Condessa Beauty//Agenda do Studio//PT', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + r.codigo + '@condessabeauty',
      'DTSTAMP:' + utc,
      'DTSTART:' + f(ini),
      'DTEND:' + f(fim),
      'SUMMARY:' + esc(p.nome + ' · Condessa Beauty Studio'),
      'LOCATION:' + esc(C.estudio.endereco),
      'DESCRIPTION:' + esc('Código ' + r.codigo + '. ' + detalhes + '. Dúvidas: WhatsApp ' + C.estudio.whatsappTexto + '.'),
      'BEGIN:VALARM', 'TRIGGER:-PT3H', 'ACTION:DISPLAY', 'DESCRIPTION:Seu horário no Studio', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n');
    var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    var a = h('a', { href: url, download: 'condessa-' + r.codigo + '.ics' });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  });

  /* ---------- Já agendei ---------- */

  $('#form-consulta').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target;
    var caixa = $('#erro-consulta');
    var res = $('#consulta-resultado');
    var codigo = f.codigo.value.trim().toUpperCase();
    var tel = soDigitos(f.telefone.value);
    res.hidden = true;
    if (codigo.length < 6 || tel.length < 10) {
      caixa.textContent = 'Digite o código e o WhatsApp com DDD.';
      caixa.hidden = false;
      return;
    }
    caixa.hidden = true;
    var botao = f.querySelector('button[type="submit"]');
    botao.disabled = true;
    api.consultar(codigo, tel).then(function (r) {
      cartaoResumo(res, r, true);
      res.appendChild(h('div.ag-resumo__linhas', null, [
        h('a.link-seta', {
          href: 'https://api.whatsapp.com/send?phone=' + C.estudio.whatsapp + '&text=' +
            encodeURIComponent('Olá! Quero falar sobre o meu agendamento ' + r.codigo + ' (' + pacote(servicosDe(r)).nomes + ').'),
          target: '_blank', rel: 'noopener', texto: 'Remarcar ou cancelar pelo WhatsApp'
        })
      ]));
      res.hidden = false;
    }).catch(function (e) {
      caixa.textContent = e.message;
      caixa.hidden = false;
    }).then(function () { botao.disabled = false; });
  });

  /* ---------- Partida ---------- */

  var escolherModo = function () {
    var base = 'api/index.php';
    if (location.protocol === 'file:') return Promise.resolve(ApiDemo());
    var tempo = new Promise(function (_, no) { setTimeout(function () { no(new Error('tempo')); }, 4000); });
    var pedido = fetch(base + '?acao=config', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('sem api');
      return r.json();
    });
    return Promise.race([pedido, tempo]).then(function (j) {
      return j && j.modo === 'real' ? ApiReal(base) : ApiDemo();
    }).catch(function () { return ApiDemo(); });
  };

  var retomarReserva = function () {
    var salva = ler('condessa-agenda-reserva');
    if (!salva || !salva.token) return Promise.resolve(false);
    return api.status(salva.token).then(function (r) {
      var lista = servicosDe(r);
      if (!lista.length) return false;
      est.servicos = lista; est.data = r.data; est.hora = r.hora; est.reserva = r;
      if (r.status === 'aguardando') { ir('pagamento', { substituir: true }); return true; }
      if (r.status === 'confirmado' || r.status === 'conflito') { guardar('condessa-agenda-reserva', null); ir('confirmado', { substituir: true }); return true; }
      guardar('condessa-agenda-reserva', null);
      est.reserva = null;
      return false;
    }).catch(function () { guardar('condessa-agenda-reserva', null); return false; });
  };

  var entrar = function () {
    var q = new URLSearchParams(location.search);
    var s = q.get('servico') ? servicoPorId(q.get('servico')) : null;
    var cat = q.get('categoria');
    if (cat === 'rosto') cat = 'labios'; // links antigos, de antes de Lábios e Depilação virarem tópicos
    history.replaceState({ tela: 'inicio' }, '', location.pathname + location.search);
    // procedimento fora da agenda: abre a categoria dele
    if (s && s.modo === 'oculto') { cat = cat || s.cat; s = null; }
    if (s && s.modo !== 'online') {
      est.cat = s.cat;
      ir('servicos');
      abrirOrientacao(s);
    } else if (s) {
      est.servicos = [s];
      est.cat = s.cat;
      ir('servicos', { focar: false });
      ir('horario');
    } else if (cat && categoria(cat)) {
      est.cat = cat;
      ir('servicos');
    } else {
      ir('inicio', { substituir: true, focar: false });
    }
  };

  Promise.all([
    // no-cache: revalida sempre, para preço ou regra alterados no catálogo valerem na hora
    fetch('assets/data/agenda.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }),
    escolherModo(),
    window.CondessaCatalogo ? window.CondessaCatalogo.carregar() : null
  ]).then(function (res) {
    C = res[0];
    api = res[1];
    aplicarRegras(res[2] && res[2].catalogo.agenda);
    // No servidor o endereço fica limpo (/condessa/agendamento, que o servidor já
    // atende). Aberto direto do arquivo (file://) o .html continua, senão não abriria.
    if (/^https?:$/.test(location.protocol) && /\/agendamento\.html$/.test(location.pathname)) {
      history.replaceState(history.state, '', location.pathname.replace(/\.html$/, '') + location.search + location.hash);
    }
    if (api.modo === 'demo') $('#aviso-demo').hidden = false;
    montarInicio();
    return retomarReserva().then(function (retomou) { if (!retomou) entrar(); });
  }).catch(function () {
    var app = $('#app');
    app.insertBefore(h('div.ag-sem-js', null, [
      h('p', { texto: 'Não foi possível abrir a agenda agora.' }),
      h('p', null, ['Tente recarregar a página ou marque pelo ', h('a', { href: 'https://api.whatsapp.com/send?phone=5531975108617', texto: 'WhatsApp do Studio' }), '.'])
    ]), app.firstChild);
  });
})();
