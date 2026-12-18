/* Gerência: agenda do Studio pelo concentrador de agenda (OdinChat, na frente da Trinks).
   Aparece quando o servidor tem 'agenda' em config.php. Endpoints da coleção
   postman/Scheduling, sempre por api/loja.php (que confere a senha da gerente).

   Aba Agenda:  quem vem no dia · confirmar, marcar contato, atendida, faltou, desmarcar
                novo agendamento (encaixe) com os horários livres
                o que o site e o atendimento marcaram (histórico) e a cota da Trinks */
(function () {
  'use strict';

  var Cat = window.CondessaCatalogo;
  var G = window.CondessaGerente;
  if (!Cat || !G) return;
  var $ = G.$;
  var criar = G.criar;
  var moeda = G.moeda;

  var estado = { pronto: false, dia: '', servicos: [], profissionais: [], hora: '' };

  var doisDigitos = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoDe = function (d) { return d.getFullYear() + '-' + doisDigitos(d.getMonth() + 1) + '-' + doisDigitos(d.getDate()); };
  var hoje = function () { return isoDe(new Date()); };
  var somarDias = function (iso, n) {
    var p = iso.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n);
    return isoDe(d);
  };
  var porExtenso = function (iso) {
    var p = iso.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  };
  var dataHora = function (v) {
    var d = v ? new Date(v) : null;
    return d && !isNaN(d) ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  };
  var id = function (v) { return encodeURIComponent(String(v)); };

  var falhou = function (e) {
    if (e && e.codigo === 'sessao') { G.mostrarEntrada('Sua sessão terminou. Entre de novo para continuar.'); return; }
    G.avisar((e && e.message) || 'Não foi possível concluir agora.', true);
  };
  var ocupar = function (botao, promessa) {
    if (botao) botao.disabled = true;
    var soltar = function () { if (botao) botao.disabled = false; };
    return promessa.then(function (v) { soltar(); return v; }, function (e) { soltar(); throw e; });
  };
  var chamar = function (metodo, caminho, corpo) {
    return Cat.agenda(metodo, caminho, corpo).then(function (r) { return r.dados; });
  };
  var etiqueta = function (texto, tipo) { return criar('span', 'g-etq' + (tipo ? ' g-etq--' + tipo : ''), texto); };
  var botao = function (texto, dados, classe) {
    var b = criar('button', classe || 'botao botao--linha g-topo-botao', texto);
    b.type = 'button';
    for (var k in dados) b.setAttribute('data-' + k, dados[k]);
    return b;
  };

  /* =====================================================================
     O DIA
     ===================================================================== */

  var TIPO_SITUACAO = { confirmado: 'ok', contatado: 'aviso', reagendar: 'aviso', cancelado: 'erro', 'sem-resposta': 'erro' };

  var carregarDia = function (dia, quem) {
    estado.dia = dia || estado.dia || hoje();
    $('a-dia').value = estado.dia;
    $('a-dia-nome').textContent = porExtenso(estado.dia);
    return ocupar(quem, chamar('GET', 'c/appointments?includeCancelled=true&date=' + estado.dia)).then(function (r) {
      var lista = (r && r.appointments) || [];
      var caixa = $('a-lista');
      caixa.textContent = '';
      var resumo = [(r && r.total != null ? r.total : lista.length) + ' agendamento(s)'];
      for (var k in ((r && r.summary) || {})) if (r.summary[k]) resumo.push(k + ': ' + r.summary[k]);
      $('a-resumo').textContent = resumo.join(' · ');
      $('a-vazio').hidden = lista.length > 0;
      lista.forEach(function (a) {
        var li = criar('li', 'g-ag' + (a.cancelled ? ' is-cancelado' : ''));
        var hora = criar('div', 'g-ag__hora');
        hora.appendChild(criar('b', '', a.time || ''));
        hora.appendChild(criar('small', '', (a.durationMinutes || 0) + ' min'));
        li.appendChild(hora);
        var info = criar('div', 'g-ag__info');
        var nome = criar('div', 'g-ag__nome');
        nome.appendChild(criar('b', '', a.patient || 'Sem nome'));
        var sit = (a.confirmation && a.confirmation.situation) || 'pendente';
        nome.appendChild(etiqueta(a.cancelled ? 'desmarcado' : sit, a.cancelled ? 'erro' : TIPO_SITUACAO[sit]));
        info.appendChild(nome);
        info.appendChild(criar('span', '', [a.service, a.professional].filter(Boolean).join(' · ')));
        info.appendChild(criar('span', '', [a.status, a.phone, a.price ? moeda.format(a.price) : '', a.cancelReason].filter(Boolean).join(' · ')));
        if (a.notes) info.appendChild(criar('span', 'g-ag__obs', a.notes));
        if (!a.cancelled) {
          var acoes = criar('div', 'g-botoes');
          acoes.appendChild(botao('Confirmar', { ag: a.id, fazer: 'confirm' }));
          acoes.appendChild(botao('Contatada', { ag: a.id, fazer: 'contatado' }));
          acoes.appendChild(botao('Sem resposta', { ag: a.id, fazer: 'sem-resposta' }));
          acoes.appendChild(botao('Atendida', { ag: a.id, fazer: 'finished' }));
          acoes.appendChild(botao('Faltou', { ag: a.id, fazer: 'noshow' }));
          acoes.appendChild(botao('Desmarcar', { ag: a.id, fazer: 'cancel', nome: a.patient || '' }, 'botao botao--linha g-topo-botao g-ag__desmarcar'));
          info.appendChild(acoes);
        }
        li.appendChild(info);
        caixa.appendChild(li);
      });
    }, function (e) { falhou(e); });
  };

  var agir = function (b) {
    var ag = id(b.getAttribute('data-ag'));
    var fazer = b.getAttribute('data-fazer');
    var feito = function (recado) { return function () { G.avisar(recado); return carregarDia(); }; };
    if (fazer === 'confirm') {
      ocupar(b, chamar('POST', 'c/appointments/' + ag + '/confirm')).then(feito('Confirmado na agenda'), falhou);
    } else if (fazer === 'contatado' || fazer === 'sem-resposta') {
      ocupar(b, chamar('POST', 'c/appointments/' + ag + '/confirmation', { situation: fazer, channel: 'whatsapp', note: '' }))
        .then(feito(fazer === 'contatado' ? 'Marcada como contatada' : 'Marcada como sem resposta'), falhou);
    } else if (fazer === 'finished' || fazer === 'noshow') {
      ocupar(b, chamar('POST', 'c/appointments/' + ag + '/status/' + fazer)).then(feito(fazer === 'finished' ? 'Marcada como atendida' : 'Marcada como falta'), falhou);
    } else if (fazer === 'cancel') {
      G.pedirNome('Desmarcar ' + (b.getAttribute('data-nome') || 'este horário') + '?', 'Motivo', 'Cancelado pela cliente').then(function (motivo) {
        if (motivo === null) return;
        chamar('POST', 'c/appointments/' + ag + '/cancel', { reason: motivo, cancelledBy: 1 }).then(feito('Horário desmarcado'), falhou);
      });
    }
  };

  /* =====================================================================
     NOVO AGENDAMENTO (encaixe feito pela equipe)
     ===================================================================== */

  var preencher = function (select, opcoes, valor) {
    select.textContent = '';
    opcoes.forEach(function (o) {
      var op = criar('option', '', o[1]);
      op.value = o[0];
      select.appendChild(op);
    });
    select.value = valor || '';
  };

  var carregarCatalogo = function () {
    return Promise.all([chamar('GET', 'c/services'), chamar('GET', 'c/specialties')]).then(function (r) {
      estado.servicos = (Array.isArray(r[0]) ? r[0] : []).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'pt-BR'); });
      preencher($('n-especialidade'), [['', 'Todas as áreas']].concat((Array.isArray(r[1]) ? r[1] : []).map(function (e) { return [e.id, e.name]; })), '');
      listarServicos();
      // sugestões para os campos "ID do serviço na Trinks" da aba Studio
      var lista = $('lista-servicos-agenda');
      lista.textContent = '';
      estado.servicos.forEach(function (s) {
        var op = criar('option');
        op.value = s.id;
        op.label = s.name + ' · ' + s.durationMinutes + ' min' + (s.specialty ? ' · ' + s.specialty : '');
        lista.appendChild(op);
      });
      ['s-trinks', 'av-trinks'].forEach(function (c) { if ($(c)) $(c).setAttribute('list', 'lista-servicos-agenda'); });
    });
  };
  var listarServicos = function () {
    var area = $('n-especialidade').value;
    preencher($('n-servico'), [['', 'Escolha o procedimento']].concat(estado.servicos.filter(function (s) {
      return !area || s.specialtyId === area;
    }).map(function (s) { return [s.id, s.name + ' (' + s.durationMinutes + ' min)']; })), '');
    preencher($('n-profissional'), [['', 'Qualquer profissional']], '');
    limparHorarios('Escolha o procedimento e o dia.');
  };
  var limparHorarios = function (recado) {
    estado.hora = '';
    $('n-horarios').textContent = '';
    $('n-horarios').appendChild(criar('p', 'g-fraco', recado));
  };

  var carregarProfissionais = function () {
    var s = $('n-servico').value;
    if (!s) { preencher($('n-profissional'), [['', 'Qualquer profissional']], ''); return Promise.resolve(); }
    return chamar('GET', 'c/professionals?service=' + id(s)).then(function (ps) {
      preencher($('n-profissional'), [['', 'Qualquer profissional']].concat((Array.isArray(ps) ? ps : []).map(function (p) { return [p.id, p.nickname || p.name]; })), '');
    }, falhou);
  };

  var carregarHorarios = function () {
    var s = $('n-servico').value;
    var dia = $('n-dia').value;
    if (!s || !dia) { limparHorarios('Escolha o procedimento e o dia.'); return; }
    limparHorarios('Consultando os horários…');
    var q = 'service=' + id(s) + ($('n-profissional').value ? '&professional=' + id($('n-profissional').value) : '');
    chamar('GET', 'c/schedule/' + dia + '?' + q).then(function (r) {
      var horas = (r && r.slots) || [];
      if (!horas.length) { limparHorarios('Sem horário livre nesse dia.'); return; }
      mostrarHorarios(horas);
    }, function (e) { limparHorarios(e.message || 'Não foi possível consultar.'); });
  };
  var mostrarHorarios = function (horas) {
    var caixa = $('n-horarios');
    caixa.textContent = '';
    horas.forEach(function (h) {
      var b = criar('button', 'g-hora' + (h === estado.hora ? ' is-escolhida' : ''), h);
      b.type = 'button';
      b.setAttribute('data-hora', h);
      b.setAttribute('aria-pressed', h === estado.hora ? 'true' : 'false');
      caixa.appendChild(b);
    });
  };

  var erroNovo = function (texto) {
    $('n-erro').textContent = texto;
    $('n-erro').hidden = !texto;
  };

  var agendar = function (ev) {
    ev.preventDefault();
    var telefone = $('n-telefone').value.replace(/\D/g, '');
    var nome = $('n-nome').value.trim();
    if (!$('n-servico').value || !$('n-dia').value || !estado.hora) { erroNovo('Escolha o procedimento, o dia e o horário.'); return; }
    if (telefone.length < 10 || nome.length < 2) { erroNovo('Informe o nome e o telefone com DDD.'); return; }
    if (telefone.length <= 11) telefone = '55' + telefone;
    erroNovo('');
    var corpo = {
      serviceId: $('n-servico').value, professionalId: $('n-profissional').value || null,
      date: $('n-dia').value, time: estado.hora,
      patientPhone: telefone, patientName: nome,
      notes: $('n-obs').value.trim() || 'Marcado pela gerência do site.', force: false, source: 'gerencia'
    };
    ocupar(ev.target.querySelector('button[type="submit"]'), Cat.agenda('POST', 'c/appointments', corpo)).then(function (r) {
      if (r.status === 409) {
        var outras = (r.dados && r.dados.alternatives) || [];
        erroNovo('Esse horário acabou de ser ocupado.' + (outras.length ? ' Livres no mesmo dia: ' + outras.join(', ') + '.' : ''));
        carregarHorarios();
        return;
      }
      G.avisar('Agendado: ' + nome + ', ' + porExtenso(corpo.date) + ' às ' + corpo.time);
      ['n-telefone', 'n-nome', 'n-obs'].forEach(function (c) { $(c).value = ''; });
      limparHorarios('Escolha o procedimento e o dia.');
      $('a-novo').open = false;
      carregarHistorico();
      return carregarDia(corpo.date);
    }).catch(function (e) { if (e.codigo === 'sessao') falhou(e); else erroNovo(e.message); });
  };

  // Quem já é cliente: ao sair do campo do telefone, traz o nome do cadastro.
  var buscarCliente = function () {
    var telefone = $('n-telefone').value.replace(/\D/g, '');
    if (telefone.length < 10 || $('n-nome').value.trim()) return;
    chamar('GET', 'c/patients?phone=' + (telefone.length <= 11 ? '55' + telefone : telefone)).then(function (ps) {
      var p = (Array.isArray(ps) ? ps : [])[0];
      if (p && p.name && !$('n-nome').value.trim()) { $('n-nome').value = p.name; G.avisar('Cliente já cadastrada: ' + p.name); }
    }, function () { /* sem cadastro ou busca indisponível: a gerente digita o nome */ });
  };

  /* =====================================================================
     HISTÓRICO E COTA
     ===================================================================== */

  var carregarHistorico = function () {
    return chamar('GET', 'history?limit=50').then(function (lista) {
      lista = Array.isArray(lista) ? lista : [];
      var caixa = $('a-historico');
      caixa.textContent = '';
      if (!lista.length) { caixa.appendChild(criar('p', 'g-fraco', 'Nada marcado pelo site ou pelo atendimento ainda.')); return; }
      var ul = criar('ul', 'g-lista-simples');
      lista.forEach(function (h) {
        var quando = h.start || (h.date ? h.date + (h.time ? 'T' + h.time : '') : '');
        var partes = [dataHora(quando) || h.date || '', h.patient || h.patientName, h.service || h.serviceName, h.professional || h.professionalName,
          h.action || h.status, h.source ? 'via ' + h.source : ''].filter(Boolean);
        ul.appendChild(criar('li', '', partes.join(' · ')));
      });
      caixa.appendChild(ul);
    }, function (e) { if (e.codigo === 'sessao') falhou(e); });
  };

  var carregarCota = function () {
    return chamar('GET', 'c/quota').then(function (q) {
      if (!q || q.total == null) { $('a-cota').textContent = ''; return; }
      var usado = Number(q.used) || 0;
      var total = Number(q.total) || 0;
      $('a-cota').textContent = 'Consultas à Trinks neste mês: ' + usado.toLocaleString('pt-BR') + ' de ' + total.toLocaleString('pt-BR') +
        (q.plan ? ' (' + q.plan + ')' : '') + (total && usado / total > 0.8 ? ' — perto do limite' : '');
    }, function () { $('a-cota').textContent = ''; });
  };

  var ligar = function () {
    $('a-dia').addEventListener('change', function () { if (this.value) carregarDia(this.value); });
    $('a-hoje').addEventListener('click', function () { carregarDia(hoje(), this); });
    $('a-antes').addEventListener('click', function () { carregarDia(somarDias(estado.dia, -1), this); });
    $('a-depois').addEventListener('click', function () { carregarDia(somarDias(estado.dia, 1), this); });
    $('a-lista').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-fazer]');
      if (b) agir(b);
    });
    $('n-especialidade').addEventListener('change', listarServicos);
    $('n-servico').addEventListener('change', function () { carregarProfissionais().then(carregarHorarios); });
    $('n-profissional').addEventListener('change', carregarHorarios);
    $('n-dia').addEventListener('change', carregarHorarios);
    $('n-horarios').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-hora]');
      if (!b) return;
      estado.hora = b.getAttribute('data-hora');
      mostrarHorarios(Array.prototype.map.call($('n-horarios').querySelectorAll('[data-hora]'), function (x) { return x.getAttribute('data-hora'); }));
    });
    $('n-telefone').addEventListener('blur', buscarCliente);
    $('form-a-novo').addEventListener('submit', agendar);
  };

  // Chamado pela gerência quando o painel abre.
  var iniciar = function () {
    var ligada = Cat.agendaLigada() && Cat.modo() === 'real';
    $('aba-magenda').hidden = !ligada;
    if (!ligada) return false;
    if (!estado.pronto) {
      estado.pronto = true;
      ligar();
    }
    $('n-dia').value = hoje();
    $('n-dia').min = hoje();
    carregarDia(hoje());
    carregarCatalogo().catch(falhou);
    carregarHistorico();
    carregarCota();
    return true;
  };

  window.CondessaGerenteAgenda = { iniciar: iniciar };
})();
