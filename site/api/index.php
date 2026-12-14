<?php
/* API do agendamento do Studio. Uma porta só: index.php?acao=...

   GET  config                      modo "real" ou "demo" (demo = faltam chaves em config.php)
   GET  horarios&servico=&data=     horários livres do dia (Trinks, menos reservas em andamento)
   POST reservar                    segura o horário e gera o Pix do sinal (Mercado Pago)
   GET  status&token=               situação da reserva; confere o Pix se ainda estiver aguardando
   POST liberar                     a cliente desistiu antes de pagar
   POST consultar                   "já agendei": código + WhatsApp
   POST webhook                     aviso do Mercado Pago; grava na Trinks quando o Pix é aprovado */

require __DIR__ . '/nucleo.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function responder(array $dados, int $http = 200): void
{
    http_response_code($http);
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function corpoJson(): array
{
    $bruto = file_get_contents('php://input', false, null, 0, 20000);
    $j = json_decode($bruto ?: '[]', true);
    return is_array($j) ? $j : [];
}

function exigirPost(): void
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new ErroPublico('Método não permitido.', 'metodo', 405);
}

function exigirReal(): void
{
    if (!modoReal()) throw new ErroPublico('A agenda online ainda não está ativa.', 'demo', 503);
}

function texto($v, int $max): string
{
    $v = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string) $v));
    return mb_substr($v, 0, $max);
}

function dataValida(string $data): string
{
    $d = DateTime::createFromFormat('!Y-m-d', $data);
    if (!$d || $d->format('Y-m-d') !== $data) throw new ErroPublico('Data inválida.', 'data');
    $hoje = new DateTime('today');
    $limite = (clone $hoje)->modify('+' . (int) regras()['diasAFrente'] . ' days');
    if ($d < $hoje || $d >= $limite) throw new ErroPublico('Escolha um dia dentro da agenda aberta.', 'data');
    return $data;
}

function ipCliente(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64);
}

// "a,b,c" ou ["a","b"] → serviços do catálogo (1 a 4, sem repetir, na ordem escolhida)
function listaDeServicos($entrada): array
{
    $ids = is_array($entrada) ? $entrada : explode(',', (string) $entrada);
    $ids = array_values(array_unique(array_filter(array_map(function ($v) { return trim((string) $v); }, $ids))));
    if (!$ids) throw new ErroPublico('Escolha um procedimento.', 'servico');
    if (count($ids) > 4) throw new ErroPublico('Escolha até 4 procedimentos por agendamento.', 'servico');
    if (count($ids) > 1 && in_array('avaliacao', $ids, true)) throw new ErroPublico('A avaliação é agendada sozinha.', 'servico');
    $lista = array_map('servico', $ids);
    // a gerente tirou o procedimento da agenda online (WhatsApp, avaliação antes ou oculto)
    // ou ele ainda não tem o serviço cadastrado na Trinks
    foreach ($lista as $s) {
        if (!empty($s['modo']) || empty($s['trinksId'])) throw new ErroPublico('Esse procedimento não é marcado pela agenda online. Fale com a gente pelo WhatsApp.', 'servico');
    }
    return $lista;
}

function novoCodigo(): string
{
    $letras = 'ACDEFGHJKMNPQRTUVWXY34679';
    for ($t = 0; $t < 20; $t++) {
        $c = 'CDS-';
        for ($i = 0; $i < 4; $i++) $c .= $letras[random_int(0, strlen($letras) - 1)];
        if (!reservaPor('codigo', $c)) return $c;
    }
    throw new RuntimeException('Sem código livre');
}

$acao = (string) ($_GET['acao'] ?? '');

try {
    switch ($acao) {

        case 'config':
            responder(['modo' => modoReal() ? 'real' : 'demo']);

        case 'horarios':
            exigirReal();
            $lista = listaDeServicos($_GET['servicos'] ?? ($_GET['servico'] ?? ''));
            $data = dataValida((string) ($_GET['data'] ?? ''));
            responder(planoDoDia($lista, $data));

        case 'reservar':
            exigirPost();
            exigirReal();
            $in = corpoJson();
            $lista = listaDeServicos($in['servicos'] ?? ($in['servico'] ?? ''));
            $data = dataValida((string) ($in['data'] ?? ''));
            $hora = (string) ($in['hora'] ?? '');
            if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $hora)) throw new ErroPublico('Horário inválido.', 'hora');
            $nome = texto($in['nome'] ?? '', 80);
            $tel = preg_replace('/\D/', '', (string) ($in['telefone'] ?? ''));
            $email = texto($in['email'] ?? '', 120);
            $obs = texto($in['obs'] ?? '', 300);
            if (mb_strlen($nome) < 3) throw new ErroPublico('Digite o seu nome completo.', 'nome');
            if (strlen($tel) < 10 || strlen($tel) > 11) throw new ErroPublico('Confira o WhatsApp com DDD.', 'telefone');
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new ErroPublico('Confira o e-mail.', 'email');
            if (empty($in['aceite'])) throw new ErroPublico('É preciso concordar com a política para continuar.', 'aceite');
            // escolha de profissional só vale com um procedimento; com vários, a agenda distribui
            $pedido = count($lista) === 1 && isset($in['profissionalId']) && $in['profissionalId'] !== null ? (int) $in['profissionalId'] : null;

            limitarPorIp(ipCliente(), 6, 1800);

            // confere de novo na Trinks e monta a sequência
            $agenda = planoDoDia($lista, $data);
            $livre = null;
            foreach ($agenda['horarios'] as $x) if ($x['hora'] === $hora) $livre = $x;
            if (!$livre || ($pedido && !in_array($pedido, $livre['plano'][0]['profissionais'], true))) {
                throw new ErroPublico('Esse horário acabou de ser ocupado. Escolha outro, por favor.', 'ocupado', 409);
            }
            if ($pedido) $livre['plano'][0]['profissionalId'] = $pedido;
            $nomes = array_column($agenda['profissionais'], 'nome', 'id');
            $porId = [];
            foreach ($lista as $s) $porId[$s['id']] = $s;
            $itens = [];
            $total = 0.0;
            foreach ($livre['plano'] as $etapa) {
                $s = $porId[$etapa['servico']];
                $itens[] = [
                    'servico' => $s['id'],
                    'trinks_servico' => (int) $s['trinksId'],
                    'hora' => $etapa['hora'],
                    'minutos' => (int) $s['minutos'],
                    'profissional_id' => (int) $etapa['profissionalId'],
                    'profissional' => (string) ($nomes[$etapa['profissionalId']] ?? ''),
                    'preco' => (float) $s['preco'],
                ];
                $total += (float) $s['preco'];
            }
            $minutosTotal = array_sum(array_column($itens, 'minutos'));

            $r = [
                'codigo' => novoCodigo(),
                'token' => bin2hex(random_bytes(16)),
                'status' => 'criando',
                'servico' => implode(',', array_column($itens, 'servico')),
                'trinks_servico' => $itens[0]['trinks_servico'],
                'data' => $data,
                'hora' => $hora,
                'minutos' => $minutosTotal,
                'profissional_id' => $itens[0]['profissional_id'],
                'profissional' => implode(' e ', array_unique(array_filter(array_column($itens, 'profissional')))),
                'preco' => $total,
                'sinal' => count($lista) === 1 && !empty($lista[0]['sinalIntegral']) ? round($total, 2) : sinalDe($total),
                'nome' => $nome,
                'telefone' => $tel,
                'email' => $email,
                'obs' => $obs,
                'itens' => json_encode($itens, JSON_UNESCAPED_UNICODE),
                'expira_em' => time() + (int) regras()['minutosParaPagar'] * 60,
                'criado_em' => time(),
                'ip' => ipCliente(),
            ];
            $cols = array_keys($r);
            db()->prepare('INSERT INTO reservas (' . implode(',', $cols) . ') VALUES (:' . implode(',:', $cols) . ')')->execute($r);

            // duas pessoas no mesmo horário ao mesmo tempo: fica quem chegou primeiro
            $st = db()->prepare("SELECT * FROM reservas WHERE data = ? AND codigo <> ?
                AND rowid < (SELECT rowid FROM reservas WHERE codigo = ?)
                AND ((status IN ('criando', 'aguardando') AND expira_em > ?) OR status IN ('pago', 'pago_erro'))");
            $st->execute([$data, $r['codigo'], $r['codigo'], time()]);
            foreach ($st->fetchAll() as $outra) {
                foreach (itensDa($outra) as $x) {
                    foreach ($itens as $i) {
                        if ((int) $x['profissional_id'] !== $i['profissional_id']) continue;
                        $a = paraMinutos($i['hora']);
                        $b = paraMinutos($x['hora']);
                        if ($a < $b + (int) $x['minutos'] && $b < $a + $i['minutos']) {
                            atualizarReserva($r['codigo'], ['status' => 'cancelada', 'erro' => 'Concorrência no mesmo horário']);
                            throw new ErroPublico('Esse horário acabou de ser ocupado. Escolha outro, por favor.', 'ocupado', 409);
                        }
                    }
                }
            }

            $oQue = implode(' + ', array_map(function ($s) { return nomeServico($s); }, $lista));
            try {
                $pix = criarPix($r, $oQue);
            } catch (Throwable $e) {
                atualizarReserva($r['codigo'], ['status' => 'cancelada', 'erro' => mb_substr($e->getMessage(), 0, 500)]);
                registrar('pix ' . $r['codigo'] . ': ' . $e->getMessage());
                throw new ErroPublico('Não conseguimos gerar o Pix agora. Tente de novo em instantes.', 'pix', 502);
            }
            atualizarReserva($r['codigo'], [
                'status' => 'aguardando',
                'mp_pagamento' => $pix['id'],
                'pix_copia' => $pix['copia'],
                'pix_qr' => $pix['qr'],
            ]);
            responder(reservaPublica(reservaPor('codigo', $r['codigo'])));

        case 'status':
            exigirReal();
            $r = reservaPor('token', (string) ($_GET['token'] ?? ''));
            if (!$r) throw new ErroPublico('Reserva não encontrada.', 'reserva', 404);
            if ($r['status'] === 'aguardando') {
                try { $r = conferirPagamento($r); } catch (Throwable $e) { registrar('status ' . $r['codigo'] . ': ' . $e->getMessage()); }
            } elseif ($r['status'] === 'pago' || $r['status'] === 'pago_erro') {
                finalizar($r['codigo'], (string) $r['mp_pagamento']);
                $r = reservaPor('codigo', $r['codigo']);
            }
            responder(reservaPublica($r));

        case 'liberar':
            exigirPost();
            exigirReal();
            $in = corpoJson();
            $r = reservaPor('token', (string) ($in['token'] ?? ''));
            if ($r && $r['status'] === 'aguardando') {
                $r = conferirPagamento($r, true); // se já pagou, confirma em vez de cancelar
                if ($r['status'] === 'aguardando') {
                    atualizarReserva($r['codigo'], ['status' => 'cancelada']);
                    try { mp('PUT', '/payments/' . rawurlencode($r['mp_pagamento']), ['status' => 'cancelled']); } catch (Throwable $e) { /* o Pix expira sozinho */ }
                }
            }
            responder(['ok' => true]);

        case 'consultar':
            exigirPost();
            exigirReal();
            limitarPorIp(ipCliente() . ':consulta', 20, 900);
            $in = corpoJson();
            $r = reservaPor('codigo', strtoupper(texto($in['codigo'] ?? '', 12)));
            $tel = preg_replace('/\D/', '', (string) ($in['telefone'] ?? ''));
            if (!$r || $r['telefone'] !== $tel || $r['status'] === 'criando') {
                throw new ErroPublico('Não encontramos um agendamento com esse código e WhatsApp.', 'reserva', 404);
            }
            $pub = reservaPublica($r);
            unset($pub['token'], $pub['pix']);
            responder($pub);

        case 'webhook':
            // O conteúdo do aviso não é confiável: só o id é usado, e o pagamento é
            // consultado direto no Mercado Pago com o nosso token.
            $in = corpoJson();
            $id = (string) ($_GET['data_id'] ?? $_GET['data.id'] ?? $in['data']['id'] ?? '');
            $tipo = (string) ($_GET['type'] ?? $in['type'] ?? $_GET['topic'] ?? '');
            if (!modoReal() || !preg_match('/^\d{1,20}$/', $id) || ($tipo !== '' && $tipo !== 'payment')) responder(['ok' => true]);

            $segredo = cfg()['mercadopago']['webhookSecret'] ?? '';
            if ($segredo) {
                $assinatura = (string) ($_SERVER['HTTP_X_SIGNATURE'] ?? '');
                $pedidoId = (string) ($_SERVER['HTTP_X_REQUEST_ID'] ?? '');
                preg_match('/ts=([^,]+)/', $assinatura, $ts);
                preg_match('/v1=([^,]+)/', $assinatura, $v1);
                $manifesto = 'id:' . strtolower($id) . ';request-id:' . $pedidoId . ';ts:' . ($ts[1] ?? '') . ';';
                if (empty($v1[1]) || !hash_equals(hash_hmac('sha256', $manifesto, $segredo), $v1[1])) responder(['ok' => false], 401);
            }

            $p = mp('GET', '/payments/' . $id);
            $r = reservaPor('codigo', (string) ($p['external_reference'] ?? ''));
            if ($r && pagamentoAprovado($p, $r)) finalizar($r['codigo'], (string) $p['id']);
            responder(['ok' => true]);

        default:
            throw new ErroPublico('Ação desconhecida.', 'acao', 404);
    }
} catch (ErroPublico $e) {
    responder(['erro' => $e->getMessage(), 'codigo' => $e->codigoErro], $e->http);
} catch (Throwable $e) {
    registrar($acao . ': ' . $e->getMessage());
    responder(['erro' => 'A agenda não respondeu agora. Tente de novo em instantes ou fale com a gente pelo WhatsApp.', 'codigo' => 'interno'], 500);
}
