<?php
/* Núcleo do agendamento: banco local, Trinks, Mercado Pago e as regras da reserva.

   Ciclo de uma reserva (coluna status):
     aguardando  Pix gerado; o horário fica segurado por regras.minutosParaPagar
     pago        Pix aprovado; gravando na Trinks
     confirmado  agendamento criado na Trinks (status Confirmado)
     conflito    pago, mas o horário foi ocupado antes da gravação: a equipe resolve
     pago_erro   pago, mas a API da Trinks falhou; novas tentativas a cada consulta
     expirada    o tempo para pagar acabou
     cancelada   a cliente desistiu antes de pagar

   Regra principal: nada é gravado na Trinks antes de o Mercado Pago dizer "approved". */

date_default_timezone_set('America/Sao_Paulo');

const TRINKS_API = 'https://api.trinks.com/v1';
const MP_API = 'https://api.mercadopago.com/v1';

final class ErroPublico extends Exception
{
    public $codigoErro;
    public $http;

    public function __construct(string $mensagem, string $codigo = 'erro', int $http = 400)
    {
        parent::__construct($mensagem);
        $this->codigoErro = $codigo;
        $this->http = $http;
    }
}

/* ---------- Pasta privada (fora da web) ----------
   Chaves (config.php), banco, trava e registro de erros ficam em
   /home/<conta>/condessa-privado, fora de public_html: nenhum endereço da internet
   chega lá, mesmo que o .htaccess deixe de valer. Sem essa pasta (ex.: no
   computador), usa api/config.php e api/dados/, protegidos pelo .htaccess. */

function pastaPrivada(): string
{
    static $p = null;
    if ($p === null) {
        $fora = dirname(__DIR__, 3) . '/condessa-privado'; // api → condessa → public_html → /home/<conta>
        $p = (is_dir($fora) && is_writable($fora)) ? $fora : __DIR__ . '/dados';
    }
    return $p;
}

/* ---------- Configuração e catálogo ---------- */

function cfg(): array
{
    static $c = null;
    if ($c === null) {
        $c = [];
        foreach ([pastaPrivada() . '/config.php', __DIR__ . '/config.php'] as $arquivo) {
            if (is_file($arquivo)) { $c = require $arquivo; break; }
        }
    }
    return $c;
}

function modoReal(): bool
{
    $c = cfg();
    $agenda = agendaAtiva() || (!empty($c['trinks']['token']) && !empty($c['trinks']['estabelecimentoId']));
    return $agenda && !empty($c['mercadopago']['accessToken']);
}

function catalogo(): array
{
    static $cat = null;
    if ($cat === null) {
        $json = file_get_contents(__DIR__ . '/../assets/data/agenda.json');
        $cat = json_decode($json, true);
        if (!is_array($cat)) throw new RuntimeException('agenda.json inválido');

        // Regras da gerência (loja.json, gravado por api/loja.php): nome, preço, duração e
        // modo de cada procedimento, os criados por ela e o horário de avaliação.
        // Sem o arquivo, vale agenda.json (sem o campo modo = agenda online).
        $loja = json_decode((string) @file_get_contents(pastaPrivada() . '/loja.json'), true);
        $ag = is_array($loja) && is_array($loja['agenda'] ?? null) ? $loja['agenda'] : [];
        $modos = is_array($ag['modos'] ?? null) ? $ag['modos'] : [];
        $ajustes = is_array($ag['servicos'] ?? null) ? $ag['servicos'] : [];
        $campos = ['nome', 'sub', 'preco', 'minutos', 'trinksId'];
        $ids = [];
        foreach ($cat['servicos'] as $i => $s) {
            $ids[$s['id']] = true;
            foreach ($campos as $k) {
                if (isset($ajustes[$s['id']][$k])) $cat['servicos'][$i][$k] = $ajustes[$s['id']][$k];
            }
        }
        $cats = array_column($cat['categorias'], 'id');
        foreach ($ajustes as $id => $a) {
            if (isset($ids[$id]) || !is_array($a) || !in_array($a['cat'] ?? '', $cats, true) || empty($a['nome'])) continue;
            $cat['servicos'][] = [
                'id' => (string) $id,
                'trinksId' => (int) ($a['trinksId'] ?? 0),
                'cat' => $a['cat'],
                'nome' => (string) $a['nome'],
                'sub' => (string) ($a['sub'] ?? ''),
                'minutos' => max(10, (int) ($a['minutos'] ?? 60)),
                'preco' => (float) ($a['preco'] ?? 0),
            ];
        }
        foreach ($cat['servicos'] as $i => $s) {
            $modo = (string) ($modos[$s['id']] ?? ($s['modo'] ?? ''));
            $cat['servicos'][$i]['modo'] = $modo === 'online' ? '' : $modo;
        }
        $av = is_array($ag['avaliacao'] ?? null) ? $ag['avaliacao'] : [];
        if (!empty($av['trinksId']) && (float) ($av['preco'] ?? 0) > 0) {
            $cat['servicos'][] = [
                'id' => 'avaliacao',
                'trinksId' => (int) $av['trinksId'],
                'cat' => 'avaliacao',
                'nome' => 'Avaliação',
                'minutos' => max(10, (int) ($av['minutos'] ?? 30)),
                'preco' => (float) $av['preco'],
                'sinalIntegral' => true, // a avaliação é paga inteira no Pix
            ];
        }
    }
    return $cat;
}

function regras(): array
{
    return catalogo()['regras'];
}

function servico(string $id): array
{
    foreach (catalogo()['servicos'] as $s) {
        if ($s['id'] === $id) return $s;
    }
    throw new ErroPublico('Procedimento não encontrado.', 'servico');
}

function nomeServico(array $s): string
{
    return $s['nome'] . (empty($s['sub']) ? '' : ' · ' . $s['sub']);
}

// Mesma conta da página: percentual do preço, com mínimo, nunca acima do preço.
function sinalDe(float $preco): float
{
    $r = regras();
    $v = max((float) $r['sinalMinimo'], round($preco * $r['sinalPercentual']) / 100);
    return round(min($preco, $v), 2);
}

/* ---------- Banco local (SQLite em api/dados/) ---------- */

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $pdo = new PDO('sqlite:' . pastaPrivada() . '/agenda.sqlite');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA busy_timeout = 5000');
    $pdo->exec('CREATE TABLE IF NOT EXISTS reservas (
        codigo TEXT PRIMARY KEY,
        token TEXT UNIQUE NOT NULL,
        status TEXT NOT NULL,
        servico TEXT NOT NULL,
        trinks_servico INTEGER NOT NULL,
        data TEXT NOT NULL,
        hora TEXT NOT NULL,
        minutos INTEGER NOT NULL,
        profissional_id INTEGER,
        profissional TEXT,
        preco REAL NOT NULL,
        sinal REAL NOT NULL,
        nome TEXT NOT NULL,
        telefone TEXT NOT NULL,
        email TEXT NOT NULL,
        obs TEXT,
        mp_pagamento TEXT,
        pix_copia TEXT,
        pix_qr TEXT,
        expira_em INTEGER NOT NULL,
        verificado_em INTEGER DEFAULT 0,
        tentativas INTEGER DEFAULT 0,
        criado_em INTEGER NOT NULL,
        pago_em INTEGER,
        trinks_cliente INTEGER,
        trinks_agendamento INTEGER,
        erro TEXT,
        ip TEXT
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS reservas_dia ON reservas (data, status)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS limites (ip TEXT NOT NULL, momento INTEGER NOT NULL)');
    // Vários procedimentos por reserva: itens = [{servico, trinks_servico, hora, minutos,
    // profissional_id, profissional, preco}]; trinks_agendamentos = {servico: id criado na Trinks}.
    $colunas = array_column($pdo->query('PRAGMA table_info(reservas)')->fetchAll(), 'name');
    if (!in_array('itens', $colunas, true)) $pdo->exec('ALTER TABLE reservas ADD COLUMN itens TEXT');
    if (!in_array('trinks_agendamentos', $colunas, true)) $pdo->exec('ALTER TABLE reservas ADD COLUMN trinks_agendamentos TEXT');
    return $pdo;
}

// Itens de uma reserva (reservas antigas, de um procedimento só, viram um item).
function itensDa(array $r): array
{
    $itens = $r['itens'] ? json_decode($r['itens'], true) : null;
    if (is_array($itens) && $itens) return $itens;
    return [[
        'servico' => $r['servico'],
        'trinks_servico' => (int) $r['trinks_servico'],
        'hora' => $r['hora'],
        'minutos' => (int) $r['minutos'],
        'profissional_id' => $r['profissional_id'] !== null ? (int) $r['profissional_id'] : null,
        'profissional' => $r['profissional'],
        'preco' => (float) $r['preco'],
    ]];
}

function reservaPor(string $campo, string $valor): ?array
{
    if (!in_array($campo, ['codigo', 'token'], true)) throw new InvalidArgumentException($campo);
    $st = db()->prepare("SELECT * FROM reservas WHERE $campo = ?");
    $st->execute([$valor]);
    $r = $st->fetch();
    return $r ?: null;
}

function atualizarReserva(string $codigo, array $campos): void
{
    $sets = [];
    foreach (array_keys($campos) as $k) {
        if (!preg_match('/^[a-z_]+$/', $k)) throw new InvalidArgumentException($k);
        $sets[] = "$k = :$k";
    }
    $campos['codigo_alvo'] = $codigo;
    db()->prepare('UPDATE reservas SET ' . implode(', ', $sets) . ' WHERE codigo = :codigo_alvo')->execute($campos);
}

// O que a página pode ver de uma reserva (sem nome, telefone e e-mail).
function reservaPublica(array $r): array
{
    $mapa = ['pago' => 'aguardando', 'pago_erro' => 'conflito'];
    $status = $mapa[$r['status']] ?? $r['status'];
    $saida = [
        'codigo' => $r['codigo'],
        'token' => $r['token'],
        'status' => $status,
        'processando' => in_array($r['status'], ['pago', 'pago_erro'], true),
        'servicos' => array_column(itensDa($r), 'servico'),
        'itens' => array_map(function ($i) {
            return [
                'servico' => $i['servico'],
                'hora' => $i['hora'],
                'minutos' => (int) $i['minutos'],
                'profissionalId' => $i['profissional_id'] !== null ? (int) $i['profissional_id'] : null,
                'profissional' => $i['profissional'],
                'preco' => (float) $i['preco'],
            ];
        }, itensDa($r)),
        'minutos' => (int) $r['minutos'],
        'data' => $r['data'],
        'hora' => $r['hora'],
        'profissionalId' => $r['profissional_id'] !== null ? (int) $r['profissional_id'] : null,
        'profissional' => $r['profissional'],
        'preco' => (float) $r['preco'],
        'sinal' => (float) $r['sinal'],
        'expiraEm' => (int) $r['expira_em'] * 1000,
    ];
    if ($r['status'] === 'aguardando') {
        $saida['pix'] = ['copia' => $r['pix_copia'], 'qrBase64' => $r['pix_qr']];
    }
    return $saida;
}

function limitarPorIp(string $ip, int $maximo, int $janelaSegundos): void
{
    $agora = time();
    db()->prepare('DELETE FROM limites WHERE momento < ?')->execute([$agora - 86400]);
    $st = db()->prepare('SELECT COUNT(*) FROM limites WHERE ip = ? AND momento > ?');
    $st->execute([$ip, $agora - $janelaSegundos]);
    if ((int) $st->fetchColumn() >= $maximo) {
        throw new ErroPublico('Muitas tentativas seguidas. Espere alguns minutos ou fale com a gente pelo WhatsApp.', 'limite', 429);
    }
    db()->prepare('INSERT INTO limites (ip, momento) VALUES (?, ?)')->execute([$ip, $agora]);
}

/* ---------- HTTP ---------- */

function http(string $metodo, string $url, array $cabecalhos, $corpo = null): array
{
    $ch = curl_init($url);
    $h = ['Accept: application/json'];
    foreach ($cabecalhos as $k => $v) $h[] = "$k: $v";
    if ($corpo !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($corpo, JSON_UNESCAPED_UNICODE));
    }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $metodo,
        CURLOPT_HTTPHEADER => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 20,
    ]);
    $resposta = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $falha = curl_error($ch);
    curl_close($ch);
    if ($resposta === false) throw new RuntimeException("HTTP $metodo $url falhou: $falha");
    $json = json_decode($resposta, true);
    return [$status, is_array($json) ? $json : ['_bruto' => substr($resposta, 0, 500)]];
}

/* ---------- Concentrador de agenda (OdinChat, na frente da Trinks) ----------
   Endpoints da coleção postman/Scheduling. Com 'agenda' preenchido em config.php, os
   horários e a gravação passam por ele (X-Api-Key) e a chave direta da Trinks deixa de
   ser usada. O concentrador guarda o catálogo por 12 h e a agenda do dia por 60 s, o
   que poupa a cota mensal da Trinks. */

function agendaCfg(): array
{
    static $c = null;
    if ($c === null) {
        $a = cfg()['agenda'] ?? [];
        $a = is_array($a) ? $a : [];
        $url = rtrim((string) ($a['url'] ?? ''), '/');
        $c = [
            'url' => preg_match('#^https://[a-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~/-]*)?$#i', $url) ? $url : '',
            'integracao' => preg_match('/^[A-Za-z0-9._~-]{1,80}$/', (string) ($a['integracao'] ?? '')) ? (string) $a['integracao'] : '',
            'apiKey' => (string) ($a['apiKey'] ?? ''),
            'conexao' => (string) ($a['conexao'] ?? ''),
        ];
    }
    return $c;
}

function agendaAtiva(): bool
{
    $c = agendaCfg();
    return $c['url'] !== '' && $c['integracao'] !== '' && $c['apiKey'] !== '';
}

// Devolve [status, json]. $caminho começa em "/" e vem depois de /api/{integracao}.
function agendaHttp(string $metodo, string $caminho, $corpo = null): array
{
    $c = agendaCfg();
    return http($metodo, $c['url'] . '/api/' . rawurlencode($c['integracao']) . $caminho, ['X-Api-Key' => $c['apiKey']], $corpo);
}

// Unidade da conta: a de config.php ou a primeira (guardada por 1 hora).
function agendaConexao(): string
{
    static $id = null;
    if ($id !== null) return $id;
    $c = agendaCfg();
    if (preg_match('/^[A-Za-z0-9._~-]{1,80}$/', $c['conexao'])) return $id = $c['conexao'];
    $arquivo = pastaPrivada() . '/agenda-conexao.json';
    $g = json_decode((string) @file_get_contents($arquivo), true);
    if (is_array($g) && is_string($g['id'] ?? null) && ($g['quando'] ?? 0) > time() - 3600 && ($g['conta'] ?? '') === $c['integracao']) return $id = $g['id'];
    [$status, $json] = agendaHttp('GET', '/connections');
    $achada = isset($json[0]['connectionId']) ? (string) $json[0]['connectionId'] : '';
    if ($status !== 200 || !preg_match('/^[A-Za-z0-9._~-]{1,80}$/', $achada)) throw new RuntimeException('Agenda: a conta não tem unidade conectada (' . $status . ')');
    @file_put_contents($arquivo, json_encode(['id' => $achada, 'conta' => $c['integracao'], 'quando' => time()]), LOCK_EX);
    return $id = $achada;
}

function agendaBase(): string
{
    return '/connections/' . rawurlencode(agendaConexao());
}

function agendaErro(array $json, int $status): string
{
    return is_string($json['error'] ?? null) && $json['error'] !== '' ? mb_substr($json['error'], 0, 300) : "respondeu $status";
}

// Horários livres do dia por profissional: [['id' => int, 'nome' => string, 'horas' => ['09:00', ...]]]
function agendaLivres(array $s, string $data, ?int $soProfissional = null): array
{
    $q = ['service' => (string) $s['trinksId'], 'duration' => (int) $s['minutos'], 'step' => (int) regras()['intervaloMinutos']];
    if ($soProfissional) $q['professional'] = (string) $soProfissional;
    [$status, $json] = agendaHttp('GET', agendaBase() . '/schedule/' . rawurlencode($data) . '?' . http_build_query($q));
    if ($status !== 200) throw new RuntimeException('Agenda ' . $data . ' ' . agendaErro($json, $status));
    $lista = [];
    foreach (is_array($json['professionals'] ?? null) ? $json['professionals'] : [] as $p) {
        if (!is_array($p) || !isset($p['professionalId']) || ($p['works'] ?? true) === false) continue;
        $horas = array_values(array_filter(is_array($p['slots'] ?? null) ? $p['slots'] : [], function ($h) {
            return is_string($h) && preg_match('/^\d{2}:\d{2}$/', $h);
        }));
        $lista[] = ['id' => (int) $p['professionalId'], 'nome' => (string) ($p['name'] ?? ''), 'horas' => $horas];
    }
    return $lista;
}

/* Grava um procedimento da reserva. O concentrador confere o horário de novo (409 se
   alguém ocupou), acha a cliente pelo telefone ou cadastra, e já deixa confirmado. */
function agendaGravar(array $r, array $i, string $obs): int
{
    [$status, $json] = agendaHttp('POST', agendaBase() . '/appointments', [
        'serviceId' => (string) $i['trinks_servico'],
        'professionalId' => (string) $i['profissional_id'],
        'date' => $r['data'],
        'time' => $i['hora'],
        'patientPhone' => '55' . $r['telefone'],
        'patientName' => $r['nome'],
        'notes' => mb_substr($obs, 0, 900),
        'force' => false,
        'source' => 'site',
    ]);
    if ($status === 409) throw new ErroPublico('Horário ocupado antes da gravação', 'conflito', 409);
    if ($status < 200 || $status >= 300) throw new RuntimeException('Agenda POST /appointments ' . agendaErro($json, $status));
    return (int) ($json['appointmentId'] ?? $json['appointment']['id'] ?? 0);
}

/* ---------- Trinks ---------- */

function trinks(string $metodo, string $caminho, array $query = [], $corpo = null): array
{
    $c = cfg()['trinks'];
    $url = TRINKS_API . $caminho . ($query ? '?' . http_build_query($query) : '');
    [$status, $json] = http($metodo, $url, [
        'X-Api-Key' => $c['token'],
        'estabelecimentoId' => (string) $c['estabelecimentoId'],
    ], $corpo);
    if ($status < 200 || $status >= 300) {
        $detalhe = $json['Message'] ?? $json['message'] ?? json_encode($json, JSON_UNESCAPED_UNICODE);
        throw new RuntimeException("Trinks $metodo $caminho respondeu $status: $detalhe");
    }
    return $json;
}

/* Horários livres do dia na Trinks, já cortados pela antecedência mínima e pelos
   horários segurados por reservas do site que ainda não chegaram à Trinks.
   Retorno: ['profissionais' => [['id','nome']], 'horarios' => [['hora','profissionais'=>[ids]]]] */
function agendaDoDia(array $s, string $data, ?int $soProfissional = null): array
{
    $r = regras();
    $query = [
        'servicoId' => $s['trinksId'],
        'servicoDuracao' => $s['minutos'],
        'intervalos' => $r['intervaloMinutos'],
        'excluirExcecoesDeAgendamentoOnline' => 'true',
    ];
    if ($soProfissional) $query['profissionalId'] = $soProfissional;

    $profissionais = [];
    $porHora = [];
    $pagina = 1;
    $paginas = 0;
    if (agendaAtiva()) {
        foreach (agendaLivres($s, $data, $soProfissional) as $p) {
            $profissionais[] = ['id' => $p['id'], 'nome' => $p['nome']];
            foreach ($p['horas'] as $hr) $porHora[$hr][] = $p['id'];
        }
    } else do {
        $query['page'] = $pagina;
        $resp = trinks('GET', '/agendamentos/profissionais/' . $data, $query);
        foreach ($resp['data'] ?? [] as $p) {
            $profissionais[] = ['id' => (int) $p['id'], 'nome' => (string) ($p['nome'] ?? '')];
            foreach ($p['horariosVagos'] ?? [] as $hr) $porHora[$hr][] = (int) $p['id'];
        }
        $paginas = (int) ($resp['totalPages'] ?? 1);
        $pagina++;
    } while ($pagina <= $paginas && $pagina <= 4);

    // antecedência mínima (a Trinks devolve até horários que já passaram)
    $limite = 0;
    if ($data === date('Y-m-d')) {
        $limite = (int) date('G') * 60 + (int) date('i') + (int) $r['antecedenciaMinutos'];
    }

    // reservas do site que seguram horário e ainda não estão na Trinks
    $seguros = horariosSegurados($data);

    $horarios = [];
    ksort($porHora);
    foreach ($porHora as $hr => $ids) {
        $ini = paraMinutos($hr);
        if ($ini < $limite) continue;
        $fim = $ini + (int) $s['minutos'];
        $ids = array_values(array_filter($ids, function ($id) use ($seguros, $ini, $fim) {
            foreach ($seguros as $x) {
                if ((int) $x['profissional_id'] !== $id) continue;
                $xi = paraMinutos($x['hora']);
                if ($ini < $xi + (int) $x['minutos'] && $xi < $fim) return false;
            }
            return true;
        }));
        if ($ids) $horarios[] = ['hora' => $hr, 'profissionais' => $ids];
    }
    return ['profissionais' => $profissionais, 'horarios' => $horarios];
}

/* Itens de reservas do site que seguram horário e ainda não estão (todos) na Trinks.
   Itens já gravados na Trinks saem da lista: a própria Trinks passa a bloqueá-los.
   $exceto: código de uma reserva a ignorar. */
function horariosSegurados(string $data, string $exceto = ''): array
{
    $st = db()->prepare("SELECT * FROM reservas WHERE data = ? AND codigo <> ?
        AND ((status IN ('criando', 'aguardando') AND expira_em > ?) OR status IN ('pago', 'pago_erro'))");
    $st->execute([$data, $exceto, time()]);
    $saida = [];
    foreach ($st->fetchAll() as $r) {
        $feitos = json_decode((string) $r['trinks_agendamentos'], true) ?: [];
        foreach (itensDa($r) as $i) {
            if (isset($feitos[$i['servico']])) continue;
            $saida[] = ['hora' => $i['hora'], 'minutos' => (int) $i['minutos'], 'profissional_id' => (int) $i['profissional_id']];
        }
    }
    return $saida;
}

/* Vários procedimentos em sequência: a partir de cada início livre do primeiro,
   o segundo começa quando o primeiro termina, e assim por diante. Cada etapa fica
   com uma profissional livre naquela hora, de preferência a mesma da etapa anterior.
   Retorno igual ao de agendaDoDia, com 'plano' em cada horário. */
function planoDoDia(array $lista, string $data): array
{
    $agendas = [];
    $profissionais = [];
    $responsaveis = []; // quem faz cada procedimento (a Trinks lista mesmo sem horário livre)
    foreach ($lista as $s) {
        $a = agendaDoDia($s, $data);
        $mapa = [];
        foreach ($a['horarios'] as $x) $mapa[$x['hora']] = $x['profissionais'];
        $agendas[] = $mapa;
        foreach ($a['profissionais'] as $p) $profissionais[$p['id']] = $p;
        $responsaveis[$s['id']] = array_column($a['profissionais'], 'id');
    }
    $horarios = [];
    foreach ($agendas[0] as $inicio => $idsPrimeiro) {
        $t = paraMinutos($inicio);
        $anterior = null;
        $plano = [];
        foreach ($lista as $i => $s) {
            $hr = sprintf('%02d:%02d', intdiv($t, 60), $t % 60);
            $ids = $agendas[$i][$hr] ?? [];
            if (!$ids) continue 2;
            $escolhido = ($anterior !== null && in_array($anterior, $ids, true)) ? $anterior : $ids[0];
            $plano[] = ['servico' => $s['id'], 'hora' => $hr, 'minutos' => (int) $s['minutos'], 'profissionalId' => $escolhido, 'profissionais' => $ids];
            $anterior = $escolhido;
            $t += (int) $s['minutos'];
        }
        $horarios[] = ['hora' => $inicio, 'profissionais' => count($lista) === 1 ? $idsPrimeiro : [], 'plano' => $plano];
    }
    return ['profissionais' => array_values($profissionais), 'responsaveis' => $responsaveis, 'horarios' => $horarios];
}

function paraMinutos(string $hhmm): int
{
    [$h, $m] = array_map('intval', explode(':', $hhmm));
    return $h * 60 + $m;
}

function clienteTrinks(array $r): int
{
    $tel = $r['telefone'];
    $busca = trinks('GET', '/clientes', ['Telefone' => '55' . $tel, 'PageSize' => 5]);
    if (!empty($busca['data'][0]['id'])) return (int) $busca['data'][0]['id'];
    $busca = trinks('GET', '/clientes', ['Telefone' => $tel, 'PageSize' => 5]);
    if (!empty($busca['data'][0]['id'])) return (int) $busca['data'][0]['id'];

    $novo = trinks('POST', '/clientes', [], [
        'nome' => $r['nome'],
        'email' => $r['email'],
        'telefones' => [[
            'ddi' => '55',
            'ddd' => substr($tel, 0, 2),
            'numero' => substr($tel, 2),
            'tipoId' => 6, // WhatsApp
        ]],
        'observacoes' => 'Cadastro feito pelo agendamento do site.',
    ]);
    if (empty($novo['id'])) throw new RuntimeException('Trinks não devolveu o id do cliente');
    return (int) $novo['id'];
}

/* ---------- Mercado Pago (Pix) ---------- */

function mp(string $metodo, string $caminho, $corpo = null, array $extra = []): array
{
    $token = cfg()['mercadopago']['accessToken'];
    [$status, $json] = http($metodo, MP_API . $caminho, ['Authorization' => 'Bearer ' . $token] + $extra, $corpo);
    if ($status < 200 || $status >= 300) {
        $detalhe = $json['message'] ?? json_encode($json, JSON_UNESCAPED_UNICODE);
        throw new RuntimeException("Mercado Pago $metodo $caminho respondeu $status: $detalhe");
    }
    return $json;
}

function criarPix(array $r, string $oQue): array
{
    $partes = preg_split('/\s+/', trim($r['nome']));
    $primeiro = array_shift($partes);
    $url = rtrim((string) (cfg()['urlPublica'] ?? ''), '/');
    $corpo = [
        'transaction_amount' => (float) $r['sinal'],
        'description' => mb_substr('Sinal · ' . $oQue, 0, 120) . ' · ' . date('d/m', strtotime($r['data'])) . ' ' . $r['hora'] . ' · Condessa Beauty Studio',
        'payment_method_id' => 'pix',
        'external_reference' => $r['codigo'],
        'date_of_expiration' => date('Y-m-d\TH:i:s.000P', (int) $r['expira_em']),
        'payer' => [
            'email' => $r['email'],
            'first_name' => $primeiro,
            'last_name' => implode(' ', $partes) ?: $primeiro,
        ],
    ];
    if (preg_match('#^https://#', $url)) $corpo['notification_url'] = $url . '/api/index.php?acao=webhook';
    $p = mp('POST', '/payments', $corpo, ['X-Idempotency-Key' => $r['token']]);
    $dados = $p['point_of_interaction']['transaction_data'] ?? [];
    if (empty($p['id']) || empty($dados['qr_code'])) throw new RuntimeException('Mercado Pago não devolveu o Pix');
    return ['id' => (string) $p['id'], 'copia' => $dados['qr_code'], 'qr' => $dados['qr_code_base64'] ?? null];
}

// Pergunta ao Mercado Pago se o Pix da reserva foi pago (no máximo a cada 8 s).
function conferirPagamento(array $r, bool $forcar = false): array
{
    if ($r['status'] !== 'aguardando' || empty($r['mp_pagamento'])) return $r;
    if (!$forcar && time() - (int) $r['verificado_em'] < 8) return $r;
    atualizarReserva($r['codigo'], ['verificado_em' => time()]);
    $p = mp('GET', '/payments/' . rawurlencode($r['mp_pagamento']));
    if (pagamentoAprovado($p, $r)) {
        finalizar($r['codigo'], (string) $p['id']);
    } elseif (time() > (int) $r['expira_em'] + 120 && in_array($p['status'] ?? '', ['pending', 'cancelled', 'rejected', 'expired'], true)) {
        atualizarReserva($r['codigo'], ['status' => 'expirada']);
    }
    return reservaPor('codigo', $r['codigo']);
}

function pagamentoAprovado(array $p, array $r): bool
{
    return ($p['status'] ?? '') === 'approved'
        && ($p['external_reference'] ?? '') === $r['codigo']
        && (float) ($p['transaction_amount'] ?? 0) + 0.001 >= (float) $r['sinal'];
}

/* ---------- Gravação na Trinks (só depois do pagamento) ---------- */

function finalizar(string $codigo, string $pagamentoId): void
{
    $trava = fopen(pastaPrivada() . '/finalizar.lock', 'c');
    flock($trava, LOCK_EX);
    try {
        $r = reservaPor('codigo', $codigo);
        if (!$r || in_array($r['status'], ['confirmado', 'conflito'], true)) return;
        if ($r['status'] === 'aguardando' || $r['status'] === 'expirada' || $r['status'] === 'cancelada') {
            atualizarReserva($codigo, ['status' => 'pago', 'pago_em' => time(), 'mp_pagamento' => $pagamentoId]);
            $r = reservaPor('codigo', $codigo);
        }
        if ((int) $r['tentativas'] >= 5) return;
        atualizarReserva($codigo, ['tentativas' => (int) $r['tentativas'] + 1]);

        $itens = itensDa($r);
        // {servico: id na Trinks} dos itens já gravados: nova tentativa nunca duplica
        $feitos = json_decode((string) $r['trinks_agendamentos'], true) ?: [];
        try {
            // os itens que faltam ainda estão livres na Trinks para as profissionais?
            foreach ($itens as $i) {
                if (isset($feitos[$i['servico']])) continue;
                $vagos = agendaDoDiaSemSeguro(servico($i['servico']), $r['data'], (int) $i['profissional_id']);
                if (!in_array($i['hora'], $vagos, true)) {
                    atualizarReserva($codigo, ['status' => 'conflito', 'erro' => 'Horário de ' . $i['servico'] . ' ocupado na Trinks antes da gravação']);
                    avisarEquipe($r, 'Pago, mas um horário foi ocupado antes de gravar na Trinks'
                        . ($feitos ? ' (parte dos procedimentos já foi gravada).' : '.'));
                    return;
                }
            }
            // pelo concentrador, a cliente é achada (ou cadastrada) pelo telefone na hora de gravar
            $clienteId = agendaAtiva() ? 0 : ($r['trinks_cliente'] ?: clienteTrinks($r));
            if ($clienteId) atualizarReserva($codigo, ['trinks_cliente' => $clienteId]);

            $obs = 'Agendado pelo site. Sinal Pix R$ ' . number_format((float) $r['sinal'], 2, ',', '.')
                . ' pago (Mercado Pago ' . $pagamentoId . '). Código ' . $codigo . '.'
                . (count($itens) > 1 ? ' ' . count($itens) . ' procedimentos em sequência.' : '')
                . ($r['obs'] ? ' Obs. da cliente: ' . $r['obs'] : '');
            foreach ($itens as $i) {
                if (isset($feitos[$i['servico']])) continue;
                if (agendaAtiva()) {
                    try {
                        $feitos[$i['servico']] = agendaGravar($r, $i, $obs . ' Valor: R$ ' . number_format((float) $i['preco'], 2, ',', '.') . '.');
                    } catch (ErroPublico $e) {
                        atualizarReserva($codigo, ['status' => 'conflito', 'erro' => 'Horário de ' . $i['servico'] . ' ocupado antes da gravação']);
                        avisarEquipe($r, 'Pago, mas um horário foi ocupado antes de gravar na agenda'
                            . ($feitos ? ' (parte dos procedimentos já foi gravada).' : '.'));
                        return;
                    }
                    atualizarReserva($codigo, ['trinks_agendamentos' => json_encode($feitos)]);
                    continue;
                }
                $novo = trinks('POST', '/agendamentos', [], [
                    'servicoId' => (int) $i['trinks_servico'],
                    'clienteId' => $clienteId,
                    'profissionalId' => (int) $i['profissional_id'],
                    'dataHoraInicio' => $r['data'] . 'T' . $i['hora'] . ':00',
                    'duracaoEmMinutos' => (int) $i['minutos'],
                    'valor' => (float) $i['preco'],
                    'observacoes' => mb_substr($obs, 0, 900),
                    'confirmado' => true,
                ]);
                $feitos[$i['servico']] = isset($novo['id']) ? (int) $novo['id'] : 0;
                atualizarReserva($codigo, ['trinks_agendamentos' => json_encode($feitos)]);
            }
            $primeiro = reset($feitos);
            atualizarReserva($codigo, [
                'status' => 'confirmado',
                'trinks_agendamento' => $primeiro ?: null,
                'erro' => null,
            ]);
        } catch (Throwable $e) {
            atualizarReserva($codigo, ['status' => 'pago_erro', 'erro' => mb_substr($e->getMessage(), 0, 500)]);
            registrar('finalizar ' . $codigo . ': ' . $e->getMessage());
            if ((int) $r['tentativas'] + 1 >= 5) avisarEquipe($r, 'Pago, mas a Trinks recusou a gravação: ' . $e->getMessage());
        }
    } finally {
        flock($trava, LOCK_UN);
        fclose($trava);
    }
}

// Horários vagos da profissional direto da Trinks (sem descontar a própria reserva).
function agendaDoDiaSemSeguro(array $s, string $data, int $profissionalId): array
{
    if (agendaAtiva()) {
        foreach (agendaLivres($s, $data, $profissionalId) as $p) {
            if ($p['id'] === $profissionalId) return $p['horas'];
        }
        return [];
    }
    $resp = trinks('GET', '/agendamentos/profissionais/' . $data, [
        'servicoId' => $s['trinksId'],
        'servicoDuracao' => $s['minutos'],
        'intervalos' => regras()['intervaloMinutos'],
        'profissionalId' => $profissionalId,
    ]);
    foreach ($resp['data'] ?? [] as $p) {
        if ((int) $p['id'] === $profissionalId) return $p['horariosVagos'] ?? [];
    }
    return [];
}

function avisarEquipe(array $r, string $motivo): void
{
    $para = cfg()['avisoEmail'] ?? '';
    if (!$para) return;
    $linhas = array_map(function ($i) {
        return '- ' . nomeServico(servico($i['servico'])) . ' às ' . $i['hora'] . ' com ' . $i['profissional'];
    }, itensDa($r));
    $texto = "$motivo\n\nCódigo: {$r['codigo']}\nCliente: {$r['nome']}\nWhatsApp: {$r['telefone']}\n"
        . "Dia: {$r['data']}\n" . implode("\n", $linhas) . "\nSinal pago: R$ {$r['sinal']}\n";
    @mail($para, '[Agenda do site] Atenção: ' . $r['codigo'], $texto, 'Content-Type: text/plain; charset=utf-8');
}

function registrar(string $linha): void
{
    @file_put_contents(pastaPrivada() . '/erros.log', date('c') . ' ' . $linha . "\n", FILE_APPEND | LOCK_EX);
}
