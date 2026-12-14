<?php
/* API da gerência: catálogo do Shop (pontos, tópicos, produtos) e regras da agenda.
   loja.php?acao=...

   GET  catalogo   catálogo publicado + modo ("real" quando há senha da gerente em
                   config.php; "demo" quando não há: a página guarda tudo no navegador)
   POST entrar     { senha }              → { token }  (vale 12 horas)
   POST sessao     { token }              → { ok }
   POST foto       { token, imagem }      → { img }    (data URL já reduzida pela página)
   POST salvar     { token, catalogo }    → { rev }    (catálogo inteiro; rev evita que um
                                                        aparelho apague o que outro gravou)

   O catálogo fica em loja.json na pasta privada (a mesma do agendamento). As fotos
   enviadas pela gerente ficam em assets/img/loja/. */

require __DIR__ . '/nucleo.php';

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

function senhaGerente(): string
{
    return (string) (cfg()['gerente']['senha'] ?? '');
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
            responder(['modo' => $ativa ? 'real' : 'demo', 'catalogo' => $ativa ? lerLoja() : null]);

        case 'entrar':
            $in = corpo(2000);
            if (!$ativa) throw new ErroPublico('A senha da gerente ainda não foi configurada no servidor.', 'demo', 503);
            limitarPorIp(substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64) . ':gerente', 8, 900);
            if (!senhaConfere(is_string($in['senha'] ?? null) ? $in['senha'] : '')) {
                throw new ErroPublico('Senha incorreta.', 'senha', 401);
            }
            responder(['token' => novoToken()]);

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
