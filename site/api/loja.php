<?php
/* API da gerência: catálogo do Shop (pontos, tópicos, produtos) e regras da agenda.
   loja.php?acao=...

   GET  catalogo   catálogo publicado + modo ("real" quando a gerente já tem senha;
                   "demo" + criarSenha quando ainda não tem: a página pede para criar)
   POST criar      { senha }              → { token }  (só enquanto não existe senha)
   POST entrar     { senha }              → { token }  (vale 12 horas)
   POST trocar     { token, atual, nova } → { token }  (as outras sessões caem)
   POST sessao     { token }              → { ok }
   POST foto       { token, imagem }      → { img }    (data URL já reduzida pela página)
   POST pedido     { itens, nome, ... }   → { integrado, numero }  (pedido da cliente, vai ao Bling)
   POST mercado    { token, metodo, caminho, corpo }   gestão do marketplace (lista em mercado.php)
   POST agenda     { token, metodo, caminho, corpo }   agenda do Studio pelo concentrador
                                                        (rotas liberadas em agendaRotas(), abaixo)
   POST mercado-produtos { token }        → { produtos, categorias }  (todos, até os escondidos)
   POST mercado-fotos    { token, produto, imagens, substituir }

   Com 'marketplace' preenchido em config.php (ver mercado.php), os produtos da loja vêm
   do Bling pelo concentrador: "catalogo" devolve também mercado.vitrine. As regras da
   agenda continuam em loja.json.
   POST salvar     { token, catalogo }    → { rev }    (catálogo inteiro; rev evita que um
                                                        aparelho apague o que outro gravou)

   A senha fica só como hash em gerente.json na pasta privada. Esqueceu a senha: apague
   esse arquivo pelo painel da hospedagem e a página volta a pedir para criar uma.
   (config.php → gerente.senha continua valendo quando gerente.json não existe.)

   O catálogo fica em loja.json na pasta privada (a mesma do agendamento). As fotos
   enviadas pela gerente ficam em assets/img/loja/. */

require __DIR__ . '/nucleo.php';
require __DIR__ . '/mercado.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const HORAS_SESSAO = 12;
const PASTA_FOTOS = __DIR__ . '/../assets/img/loja';

function responder(array $dados, int $http = 200): void
{
    http_response_code($http);
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function corpo(int $maximo): array
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new ErroPublico('Método não permitido.', 'metodo', 405);
    $bruto = (string) file_get_contents('php://input', false, null, 0, $maximo + 1);
    if (strlen($bruto) > $maximo) throw new ErroPublico('Conteúdo grande demais.', 'tamanho', 413);
    $j = json_decode($bruto, true);
    return is_array($j) ? $j : [];
}

function limpo($v, int $max): string
{
    if (!is_scalar($v)) return '';
    $v = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string) $v) ?? '');
    return mb_substr($v, 0, $max);
}

function idLimpo($v): string
{
    return is_string($v) && preg_match('/^[a-z0-9][a-z0-9-]{0,59}$/', $v) ? $v : '';
}

/* ---------- Senha e sessão ---------- */

const SENHA_MINIMA = 8;

function arquivoSenha(): string
{
    return pastaPrivada() . '/gerente.json';
}

// Hash criado pela própria gerente na página; sem ele, vale o que estiver em config.php.
function senhaGerente(): string
{
    static $s = null;
    if ($s === null) {
        $bruto = @file_get_contents(arquivoSenha());
        $j = $bruto ? json_decode($bruto, true) : null;
        $hash = is_array($j) && is_string($j['hash'] ?? null) ? $j['hash'] : '';
        $s = !empty(password_get_info($hash)['algo']) ? $hash : (string) (cfg()['gerente']['senha'] ?? '');
    }
    return $s;
}

function senhaNova($v): string
{
    $senha = is_string($v) ? $v : '';
    if (strlen($senha) < SENHA_MINIMA) throw new ErroPublico('A senha precisa ter pelo menos ' . SENHA_MINIMA . ' caracteres.', 'senha-fraca');
    if (strlen($senha) > 200) throw new ErroPublico('Senha longa demais.', 'senha-fraca');
    if (count(array_unique(str_split($senha))) < 4 || preg_match('/^(12345678|123456789|1234567890|senha123|condessa|condessa123|password)$/i', $senha)) {
        throw new ErroPublico('Essa senha é fácil demais de adivinhar. Escolha outra.', 'senha-fraca');
    }
    return $senha;
}

function conteudoSenha(string $senha): string
{
    return json_encode(['hash' => password_hash($senha, PASSWORD_DEFAULT), 'criada' => date('c')]);
}

function tokenPara(string $senha): string
{
    // o token é assinado com o hash que acabou de ser gravado
    $bruto = (string) @file_get_contents(arquivoSenha());
    $hash = (string) (json_decode($bruto, true)['hash'] ?? '');
    if ($hash === '' || !password_verify($senha, $hash)) throw new RuntimeException('Senha não gravada');
    $validade = (string) (time() + HORAS_SESSAO * 3600);
    return $validade . '.' . hash_hmac('sha256', $validade, hash('sha256', 'condessa-gerente|' . $hash));
}

function ipGerente(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64) . ':gerente';
}

function senhaConfere(string $digitada): bool
{
    $certa = senhaGerente();
    // config.php aceita a senha em texto ou o resultado de password_hash()
    if (!empty(password_get_info($certa)['algo'])) return password_verify($digitada, $certa);
    return hash_equals($certa, $digitada);
}

function assinatura(string $validade): string
{
    return hash_hmac('sha256', $validade, hash('sha256', 'condessa-gerente|' . senhaGerente()));
}

function novoToken(): string
{
    $validade = (string) (time() + HORAS_SESSAO * 3600);
    return $validade . '.' . assinatura($validade);
}

function exigirGerente(array $in): void
{
    $partes = explode('.', is_string($in['token'] ?? null) ? $in['token'] : '', 2);
    $ok = senhaGerente() !== '' && count($partes) === 2 && ctype_digit($partes[0])
        && (int) $partes[0] > time() && hash_equals(assinatura($partes[0]), $partes[1]);
    if (!$ok) throw new ErroPublico('Sua sessão terminou. Entre de novo com a senha.', 'sessao', 401);
}

/* ---------- Agenda do Studio (concentrador de agenda, coleção postman/Scheduling) ----------
   O que a gerência pode pedir: [método, caminho]. "c/" = dentro da unidade da conta.
   As rotas /api/admin/** do concentrador (configurações da unidade, credenciais) não
   entram: pedem o login do administrador do concentrador, que o site não guarda. */
function agendaRotas(): array
{
    $id = '[A-Za-z0-9._~-]{1,80}';
    return [
        ['GET', 'info'], ['GET', 'connections'], ['GET', 'history'],
        ['GET', 'c/specialties'], ['GET', 'c/services'], ['GET', 'c/professionals'],
        ['GET', 'c/schedule'], ['GET', "c/schedule/$id"], ['POST', 'c/availability'],
        ['GET', 'c/appointments'], ['GET', "c/appointments/$id"], ['POST', 'c/appointments'],
        ['POST', "c/appointments/$id/confirm"],
        ['POST', "c/appointments/$id/status/(confirmed|finished|noshow|inservice)"],
        ['POST', "c/appointments/$id/confirmation"], ['POST', "c/appointments/$id/cancel"],
        ['GET', 'c/patients'], ['POST', 'c/patients'], ['GET', 'c/quota'],
    ];
}

function agendaGerente(string $metodo, string $caminho, $corpo): array
{
    $partes = explode('?', $caminho, 2);
    $rota = $partes[0];
    $query = $partes[1] ?? '';
    if ($query !== '' && !preg_match('/^[A-Za-z0-9=&._~%+-]{1,300}$/', $query)) throw new ErroPublico('Pedido inválido.', 'agenda-rota', 400);
    $achada = false;
    foreach (agendaRotas() as $r) {
        if ($r[0] === $metodo && preg_match('#^' . $r[1] . '$#', $rota)) { $achada = true; break; }
    }
    if (!$achada) throw new ErroPublico('Essa operação não está liberada.', 'agenda-rota', 404);
    if (strpos($rota, 'c/') === 0) $destino = agendaBase() . substr($rota, 1);
    else {
        $destino = '/' . $rota;
        if ($rota === 'history') $query = 'connectionId=' . rawurlencode(agendaConexao()) . ($query !== '' ? '&' . $query : '');
    }
    return agendaHttp($metodo, $destino . ($query !== '' ? '?' . $query : ''), is_array($corpo) ? $corpo : null);
}

/* ---------- Catálogo ---------- */

function arquivoLoja(): string
{
    return pastaPrivada() . '/loja.json';
}

function lerLoja(): ?array
{
    $bruto = @file_get_contents(arquivoLoja());
    $j = $bruto ? json_decode($bruto, true) : null;
    return is_array($j) ? $j : null;
}

function lista($v, int $maximo): array
{
    return is_array($v) ? array_slice(array_values($v), 0, $maximo) : [];
}

// Nada do que chega do navegador é gravado sem passar por aqui.
function limparCatalogo(array $in): array
{
    $pontos = [];
    $topicosDe = [];
    foreach (lista($in['pontos'] ?? null, 40) as $p) {
        if (!is_array($p)) continue;
        $id = idLimpo($p['id'] ?? '');
        $nome = limpo($p['nome'] ?? '', 40);
        if ($id === '' || $nome === '' || isset($topicosDe[$id])) continue;
        $topicos = [];
        $vistos = [];
        foreach (lista($p['topicos'] ?? null, 40) as $t) {
            if (!is_array($t)) continue;
            $tid = idLimpo($t['id'] ?? '');
            $tnome = limpo($t['nome'] ?? '', 50);
            if ($tid === '' || $tnome === '' || isset($vistos[$tid])) continue;
            $vistos[$tid] = true;
            $topicos[] = ['id' => $tid, 'nome' => $tnome];
        }
        $topicosDe[$id] = $vistos;
        $pontos[] = ['id' => $id, 'nome' => $nome, 'topicos' => $topicos];
    }

    $produtos = [];
    $ids = [];
    foreach (lista($in['produtos'] ?? null, 800) as $p) {
        if (!is_array($p)) continue;
        $id = idLimpo($p['id'] ?? '');
        $nome = limpo($p['nome'] ?? '', 90);
        $ponto = idLimpo($p['ponto'] ?? '');
        $topico = idLimpo($p['topico'] ?? '');
        if ($id === '' || $nome === '' || isset($ids[$id]) || !isset($topicosDe[$ponto][$topico])) continue;
        $ids[$id] = true;

        $img = is_string($p['img'] ?? null) ? $p['img'] : '';
        if (!preg_match('/^(prod-[a-z0-9-]+\.webp|loja\/[a-f0-9]{16}\.(webp|jpg|png))$/', $img)) $img = '';

        $destaques = [];
        foreach (lista($p['pontos'] ?? null, 8) as $d) {
            $d = limpo($d, 120);
            if ($d !== '') $destaques[] = $d;
        }

        $novo = [
            'id' => $id,
            'ponto' => $ponto,
            'topico' => $topico,
            'nome' => $nome,
            'marca' => limpo($p['marca'] ?? '', 60),
            'preco' => round(min(99999, max(0, (float) (is_numeric($p['preco'] ?? null) ? $p['preco'] : 0))), 2),
            'desc' => limpo($p['desc'] ?? '', 600),
            'pontos' => $destaques,
            'selo' => limpo($p['selo'] ?? '', 24),
            'img' => $img,
            'ativo' => !isset($p['ativo']) || $p['ativo'] !== false,
            // unidades em estoque; null = sem controle
            'estoque' => is_numeric($p['estoque'] ?? null) ? min(9999, max(0, (int) $p['estoque'])) : null,
            'exemplo' => !empty($p['exemplo']),
        ];
        // cores ou tons do produto (amostras na loja), cada um com foto opcional
        $variacoes = [];
        foreach (lista($p['variacoes'] ?? null, 30) as $v) {
            if (!is_array($v)) continue;
            $vnome = limpo($v['nome'] ?? '', 40);
            if ($vnome === '') continue;
            $vcor = is_string($v['cor'] ?? null) && preg_match('/^#[0-9a-fA-F]{6}$/', $v['cor']) ? strtolower($v['cor']) : '';
            $vimg = is_string($v['img'] ?? null) && preg_match('/^(prod-[a-z0-9-]+\.webp|loja\/[a-f0-9]{16}\.(webp|jpg|png))$/', $v['img']) ? $v['img'] : '';
            $variacoes[] = ['nome' => $vnome, 'cor' => $vcor, 'img' => $vimg];
        }
        if ($variacoes) $novo['variacoes'] = $variacoes;
        $fala = limpo($p['fala'] ?? '', 200);
        if ($fala !== '') $novo['fala'] = $fala;
        if (is_array($p['pergunta'] ?? null)) {
            $opcoes = [];
            foreach (lista($p['pergunta']['opcoes'] ?? null, 10) as $o) {
                $o = limpo($o, 40);
                if ($o !== '') $opcoes[] = $o;
            }
            $rotulo = limpo($p['pergunta']['rotulo'] ?? '', 30);
            $txt = limpo($p['pergunta']['txt'] ?? '', 300);
            if ($rotulo !== '' && $txt !== '' && $opcoes) $novo['pergunta'] = ['rotulo' => $rotulo, 'txt' => $txt, 'opcoes' => $opcoes];
        }
        $produtos[] = $novo;
    }

    $ag = is_array($in['agenda'] ?? null) ? $in['agenda'] : [];
    $av = is_array($ag['avaliacao'] ?? null) ? $ag['avaliacao'] : [];
    $modos = [];
    foreach (is_array($ag['modos'] ?? null) ? array_slice($ag['modos'], 0, 300, true) : [] as $sid => $modo) {
        if (idLimpo((string) $sid) !== '' && in_array($modo, ['online', 'whatsapp', 'avaliacao', 'oculto'], true)) $modos[(string) $sid] = $modo;
    }

    // Procedimentos do Studio editados ou criados na gerência (a base fica em assets/data/agenda.json)
    $base = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/agenda.json'), true);
    $cats = is_array($base) ? array_column($base['categorias'] ?? [], 'id') : [];
    $daBase = is_array($base) ? array_flip(array_column($base['servicos'] ?? [], 'id')) : [];
    $servicos = [];
    foreach (is_array($ag['servicos'] ?? null) ? array_slice($ag['servicos'], 0, 200, true) : [] as $sid => $s) {
        $sid = idLimpo((string) $sid);
        if ($sid === '' || !is_array($s)) continue;
        $novo = isset($daBase[$sid]) ? [] : ['cat' => is_string($s['cat'] ?? null) ? $s['cat'] : ''];
        if (!isset($daBase[$sid]) && (!in_array($novo['cat'], $cats, true) || limpo($s['nome'] ?? '', 60) === '')) continue;
        foreach (['nome' => 60, 'sub' => 60, 'desc' => 500] as $k => $max) {
            if (isset($s[$k])) $novo[$k] = limpo($s[$k], $max);
        }
        if (isset($novo['nome']) && $novo['nome'] === '') unset($novo['nome']);
        if (is_numeric($s['preco'] ?? null)) $novo['preco'] = round(min(99999, max(0, (float) $s['preco'])), 2);
        if (is_numeric($s['minutos'] ?? null)) $novo['minutos'] = min(600, max(10, (int) $s['minutos']));
        if (is_numeric($s['trinksId'] ?? null)) $novo['trinksId'] = max(0, (int) $s['trinksId']);
        foreach (['aPartir', 'semPreco'] as $k) {
            if (isset($s[$k])) $novo[$k] = $s[$k] === true;
        }
        $img = is_string($s['img'] ?? null) ? $s['img'] : '';
        if (preg_match('/^(assets\/img\/proc-[a-z0-9-]+\.webp|loja\/[a-f0-9]{16}\.(webp|jpg|png))$/', $img)) $novo['img'] = $img;
        $servicos[$sid] = $novo;
    }

    return [
        'pontos' => $pontos,
        'produtos' => $produtos,
        'agenda' => [
            'avaliacao' => [
                'preco' => round(min(9999, max(0, (float) (is_numeric($av['preco'] ?? null) ? $av['preco'] : 0))), 2),
                'minutos' => min(480, max(10, (int) (is_numeric($av['minutos'] ?? null) ? $av['minutos'] : 30))),
                'abate' => !isset($av['abate']) || $av['abate'] !== false,
                'trinksId' => max(0, (int) (is_numeric($av['trinksId'] ?? null) ? $av['trinksId'] : 0)),
            ],
            // objeto mesmo quando vazio, para o navegador não receber uma lista
            'modos' => $modos ?: new stdClass(),
            'servicos' => $servicos ?: new stdClass(),
        ],
    ];
}

// Fotos que nenhum produto usa mais saem do servidor (com um dia de folga).
// Apaga fotos enviadas que nenhum produto nem procedimento do Studio usa mais (depois de um dia).
function limparFotosSoltas(array $catalogo): void
{
    $usadas = [];
    foreach ($catalogo['produtos'] as $p) {
        $usadas[basename($p['img'])] = true;
        foreach ($p['variacoes'] ?? [] as $v) {
            if ($v['img'] !== '') $usadas[basename($v['img'])] = true;
        }
    }
    foreach ((array) $catalogo['agenda']['servicos'] as $s) {
        if (!empty($s['img'])) $usadas[basename($s['img'])] = true;
    }
    foreach (glob(PASTA_FOTOS . '/*.{webp,jpg,png}', GLOB_BRACE) ?: [] as $arquivo) {
        if (!isset($usadas[basename($arquivo)]) && filemtime($arquivo) < time() - 86400) @unlink($arquivo);
    }
}

$acao = (string) ($_GET['acao'] ?? '');
$ativa = senhaGerente() !== '';

try {
    switch ($acao) {

        case 'catalogo':
            $mercado = null;
            if (mercadoAtivo()) {
                $vitrine = mercadoVitrine();
                $mercado = ['gestao' => mercadoGestao(), 'pedidos' => mercadoCfg()['pedidos'], 'vitrine' => $vitrine];
            }
            responder(['modo' => $ativa ? 'real' : 'demo', 'criarSenha' => !$ativa, 'catalogo' => $ativa ? lerLoja() : null, 'mercado' => $mercado, 'agenda' => agendaAtiva()]);

        case 'agenda':
            $in = corpo(20000);
            exigirGerente($in);
            if (!agendaAtiva()) throw new ErroPublico('A agenda ainda não foi ligada no servidor (config.php → agenda).', 'agenda', 503);
            $metodo = strtoupper(is_string($in['metodo'] ?? null) ? $in['metodo'] : 'GET');
            [$status, $json] = agendaGerente($metodo, is_string($in['caminho'] ?? null) ? $in['caminho'] : '', $in['corpo'] ?? null);
            if ($status === 409) responder(['status' => 409, 'dados' => $json]); // horário ocupado: a página mostra as alternativas
            if ($status === 401 || $status === 403) throw new ErroPublico('A agenda recusou a chave da conta. Confira a API key em config.php.', 'agenda', 502);
            if ($status < 200 || $status >= 300) throw new ErroPublico(is_string($json['error'] ?? null) ? mb_substr($json['error'], 0, 300) : "A agenda respondeu $status.", 'agenda', $status >= 400 && $status < 500 ? 422 : 502);
            responder(['status' => $status, 'dados' => isset($json['_bruto']) ? null : $json]);

        case 'pedido':
            $in = corpo(20000);
            if (!mercadoAtivo()) throw new ErroPublico('Os pedidos pelo site ainda não estão ligados.', 'mercado', 503);
            limitarPorIp(substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64) . ':pedido', 6, 3600);
            $feito = mercadoPedido($in);
            mercadoLimparCache(); // o estoque mudou
            responder($feito);

        case 'mercado':
            $in = corpo(200000);
            exigirGerente($in);
            if (!mercadoAtivo()) throw new ErroPublico('O marketplace ainda não foi configurado no servidor.', 'mercado', 503);
            $metodo = strtoupper(is_string($in['metodo'] ?? null) ? $in['metodo'] : 'GET');
            [$status, $json] = mercadoGerente($metodo, is_string($in['caminho'] ?? null) ? $in['caminho'] : '', $in['corpo'] ?? null);
            if ($status < 200 || $status >= 300) throw new ErroPublico(mercadoErro($json, $status), 'mercado', $status >= 400 && $status < 500 ? 422 : 502);
            responder(['status' => $status, 'dados' => $json]);

        case 'mercado-produtos':
            exigirGerente(corpo(2000));
            if (!mercadoAtivo()) throw new ErroPublico('O marketplace ainda não foi configurado no servidor.', 'mercado', 503);
            @set_time_limit(120);
            [$st, $cats] = mercadoChave('GET', mercadoBaseConexao() . '/categories');
            responder(['categorias' => is_array($cats['categories'] ?? null) ? $cats['categories'] : [], 'produtos' => mercadoProdutos(true)]);

        case 'mercado-fotos':
            $in = corpo(20000000);
            exigirGerente($in);
            if (!mercadoAtivo()) throw new ErroPublico('O marketplace ainda não foi configurado no servidor.', 'mercado', 503);
            responder(['dados' => mercadoFotos(
                is_scalar($in['produto'] ?? null) ? (string) $in['produto'] : '',
                is_array($in['imagens'] ?? null) ? $in['imagens'] : [],
                !empty($in['substituir'])
            )]);

        case 'criar':
            $in = corpo(2000);
            if ($ativa) throw new ErroPublico('A gerência já tem senha. Entre com ela.', 'existe', 409);
            limitarPorIp(ipGerente(), 8, 900);
            $senha = senhaNova($in['senha'] ?? null);
            // "x": só cria se o arquivo não existir, então duas pessoas ao mesmo tempo não criam duas senhas
            $arq = @fopen(arquivoSenha(), 'x');
            if (!$arq) {
                if (is_file(arquivoSenha())) throw new ErroPublico('A gerência já tem senha. Entre com ela.', 'existe', 409);
                throw new RuntimeException('Senha não gravada');
            }
            fwrite($arq, conteudoSenha($senha));
            fclose($arq);
            @chmod(arquivoSenha(), 0600);
            registrar('loja: senha da gerente criada');
            responder(['token' => tokenPara($senha)]);

        case 'entrar':
            $in = corpo(2000);
            if (!$ativa) throw new ErroPublico('A gerência ainda não tem senha. Recarregue a página para criar.', 'demo', 503);
            limitarPorIp(ipGerente(), 8, 900);
            if (!senhaConfere(is_string($in['senha'] ?? null) ? $in['senha'] : '')) {
                throw new ErroPublico('Senha incorreta.', 'senha', 401);
            }
            responder(['token' => novoToken()]);

        case 'trocar':
            $in = corpo(2000);
            exigirGerente($in);
            limitarPorIp(ipGerente(), 8, 900);
            if (!senhaConfere(is_string($in['atual'] ?? null) ? $in['atual'] : '')) {
                throw new ErroPublico('A senha atual não confere.', 'senha', 401);
            }
            $senha = senhaNova($in['nova'] ?? null);
            $tmp = arquivoSenha() . '.tmp';
            if (file_put_contents($tmp, conteudoSenha($senha)) === false || !rename($tmp, arquivoSenha())) {
                throw new RuntimeException('Senha não gravada');
            }
            @chmod(arquivoSenha(), 0600);
            registrar('loja: senha da gerente trocada');
            responder(['token' => tokenPara($senha)]);

        case 'sessao':
            exigirGerente(corpo(2000));
            responder(['ok' => true]);

        case 'foto':
            $in = corpo(1400000);
            exigirGerente($in);
            if (!preg_match('/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+\/=]+)$/', is_string($in['imagem'] ?? null) ? $in['imagem'] : '', $m)) {
                throw new ErroPublico('Não foi possível ler essa foto. Tente outra imagem.', 'foto');
            }
            $bytes = base64_decode($m[2], true);
            $info = $bytes ? @getimagesizefromstring($bytes) : false;
            $extensoes = ['image/webp' => 'webp', 'image/jpeg' => 'jpg', 'image/png' => 'png'];
            if (!$info || !isset($extensoes[$info['mime']]) || $info[0] > 2000 || $info[1] > 2000 || strlen($bytes) > 900000) {
                throw new ErroPublico('Não foi possível ler essa foto. Tente outra imagem.', 'foto');
            }
            if (!is_dir(PASTA_FOTOS) && !@mkdir(PASTA_FOTOS, 0755, true)) throw new RuntimeException('Pasta de fotos sem permissão');
            $nome = bin2hex(random_bytes(8)) . '.' . $extensoes[$info['mime']];
            if (file_put_contents(PASTA_FOTOS . '/' . $nome, $bytes) === false) throw new RuntimeException('Foto não gravada');
            responder(['img' => 'loja/' . $nome]);

        case 'salvar':
            $in = corpo(2000000);
            exigirGerente($in);
            if (!is_array($in['catalogo'] ?? null)) throw new ErroPublico('Catálogo inválido.', 'catalogo');
            $trava = fopen(pastaPrivada() . '/loja.lock', 'c');
            if (!$trava || !flock($trava, LOCK_EX)) throw new RuntimeException('Sem trava do catálogo');
            try {
                $atual = lerLoja();
                $rev = (int) ($atual['rev'] ?? 0);
                if ((int) ($in['catalogo']['rev'] ?? 0) !== $rev) {
                    throw new ErroPublico('O catálogo foi alterado em outro aparelho. Recarregue a página para ver a versão mais nova.', 'conflito', 409);
                }
                $novo = limparCatalogo($in['catalogo']);
                $novo['rev'] = $rev + 1;
                $novo['atualizado'] = date('c');
                $json = json_encode($novo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $tmp = arquivoLoja() . '.tmp';
                if ($json === false || file_put_contents($tmp, $json) === false || !rename($tmp, arquivoLoja())) {
                    throw new RuntimeException('Catálogo não gravado');
                }
            } finally {
                flock($trava, LOCK_UN);
                fclose($trava);
            }
            limparFotosSoltas($novo);
            responder(['rev' => $novo['rev']]);

        default:
            throw new ErroPublico('Ação desconhecida.', 'acao', 404);
    }
} catch (ErroPublico $e) {
    responder(['erro' => $e->getMessage(), 'codigo' => $e->codigoErro], $e->http);
} catch (Throwable $e) {
    registrar('loja ' . $acao . ': ' . $e->getMessage());
    responder(['erro' => 'Não foi possível concluir agora. Tente de novo em instantes.', 'codigo' => 'interno'], 500);
}
