<?php
/* Ponte para o concentrador de marketplaces (OdinChat / Bling). Só funções: quem
   responde pela web é loja.php. Os endpoints são os da coleção em /postman.

   Credenciais (config.php → 'marketplace'), nenhuma vai ao navegador:
     apiKey   header X-Api-Key          → rotas de dados  /api/{integracao}/...
                                           (catálogo, pedidos: pastas 4 e 6 da coleção)
     lojista  cookie marketplace_shop   → rotas de gestão /api/admin/{integracao}/...
                                           (sincronização, preço, fotos, tabelas,
                                           opcionais: pasta 5; login: pasta 7)

   O catálogo é guardado por alguns minutos na pasta privada, para a loja não depender
   do concentrador a cada visita. Se ele sair do ar, vale a última cópia. */

const MERCADO_ID = '[A-Za-z0-9._~-]{1,80}';

function mercadoCfg(): array
{
    static $c = null;
    if ($c === null) {
        $m = cfg()['marketplace'] ?? [];
        $m = is_array($m) ? $m : [];
        $l = is_array($m['lojista'] ?? null) ? $m['lojista'] : [];
        $url = rtrim((string) ($m['url'] ?? ''), '/');
        $c = [
            'url' => preg_match('#^https://[a-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~/-]*)?$#i', $url) ? $url : '',
            'integracao' => preg_match('/^' . MERCADO_ID . '$/', (string) ($m['integracao'] ?? '')) ? (string) $m['integracao'] : '',
            'apiKey' => (string) ($m['apiKey'] ?? ''),
            'conexao' => (string) ($m['conexao'] ?? ''),
            'usuario' => (string) ($l['usuario'] ?? ''),
            'senha' => (string) ($l['senha'] ?? ''),
            'cacheMinutos' => max(1, (int) ($m['cacheMinutos'] ?? 5)),
            'pedidos' => ($m['pedidos'] ?? true) !== false,
        ];
    }
    return $c;
}

// Catálogo e pedidos: basta a API key.
function mercadoAtivo(): bool
{
    $c = mercadoCfg();
    return $c['url'] !== '' && $c['integracao'] !== '' && $c['apiKey'] !== '';
}

// Gestão (sincronizar, preço, fotos, tabelas, opcionais): precisa também do login do lojista.
function mercadoGestao(): bool
{
    $c = mercadoCfg();
    return mercadoAtivo() && $c['usuario'] !== '' && $c['senha'] !== '';
}

/* ---------- HTTP ---------- */

// Devolve [status, json ou null, cookies recebidos]. $arquivo = caminho de uma imagem a enviar como "file".
function mercadoHttp(string $metodo, string $url, array $cabecalhos, $corpo = null, int $prazo = 25, ?array $arquivo = null): array
{
    $ch = curl_init($url);
    $h = ['Accept: application/json'];
    foreach ($cabecalhos as $k => $v) $h[] = "$k: $v";
    if ($arquivo !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, ['file' => new CURLFile($arquivo['caminho'], $arquivo['tipo'], $arquivo['nome'])]);
    } elseif ($corpo !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    } elseif ($metodo === 'POST' || $metodo === 'PUT') {
        $h[] = 'Content-Length: 0';
    }
    $cookies = [];
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $metodo,
        CURLOPT_HTTPHEADER => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => $prazo,
        CURLOPT_HEADERFUNCTION => function ($ch, $linha) use (&$cookies) {
            if (preg_match('/^set-cookie:\s*([^=;\s]+)=([^;\r\n]*)/i', $linha, $m)) $cookies[$m[1]] = $m[2];
            return strlen($linha);
        },
    ]);
    $resposta = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $numero = curl_errno($ch);
    $falha = curl_error($ch);
    curl_close($ch);
    if ($resposta === false) {
        if ($numero === 28) throw new ErroPublico('O marketplace demorou para responder. Tente de novo em instantes.', 'mercado-prazo', 504);
        throw new RuntimeException("Marketplace $metodo falhou: $falha");
    }
    $json = json_decode((string) $resposta, true);
    return [$status, is_array($json) ? $json : null, $cookies];
}

// Recado de erro do concentrador, quando ele manda um.
function mercadoErro(?array $json, int $status): string
{
    $m = is_array($json) && is_string($json['error'] ?? null) ? trim($json['error']) : '';
    return $m !== '' ? mb_substr($m, 0, 300) : "O marketplace respondeu $status.";
}

// Rotas de dados, com a API key. $caminho começa em "/" e vem depois de /api/{integracao}.
function mercadoChave(string $metodo, string $caminho, $corpo = null, int $prazo = 25): array
{
    $c = mercadoCfg();
    [$status, $json] = mercadoHttp($metodo, $c['url'] . '/api/' . rawurlencode($c['integracao']) . $caminho, ['X-Api-Key' => $c['apiKey']], $corpo, $prazo);
    if ($status === 401 || $status === 403) {
        registrar('mercado: API key recusada (' . $status . ')');
        throw new ErroPublico('O marketplace recusou a chave da loja. Confira a API key em config.php.', 'mercado-chave', 502);
    }
    return [$status, $json];
}

/* ---------- Sessão do lojista ---------- */

function mercadoArquivoSessao(): string
{
    return pastaPrivada() . '/mercado-sessao.json';
}

function mercadoEntrar(): string
{
    $c = mercadoCfg();
    [$status, $json, $cookies] = mercadoHttp('POST', $c['url'] . '/api/shop/login', [], ['usuario' => $c['usuario'], 'senha' => $c['senha']]);
    $cookie = (string) ($cookies['marketplace_shop'] ?? '');
    if ($status < 200 || $status >= 300 || $cookie === '') {
        registrar('mercado: login do lojista recusado (' . $status . ')');
        $porque = $status === 429 ? 'Muitas tentativas: o marketplace bloqueou o login por alguns minutos.' : 'O marketplace recusou o login do lojista. Confira usuário e senha em config.php.';
        throw new ErroPublico($porque, 'mercado-login', 502);
    }
    @file_put_contents(mercadoArquivoSessao(), json_encode(['cookie' => $cookie, 'quando' => time()]), LOCK_EX);
    @chmod(mercadoArquivoSessao(), 0600);
    return $cookie;
}

// Rotas de gestão, com a sessão do lojista. $caminho vem depois de /api/admin/{integracao}.
function mercadoLojista(string $metodo, string $caminho, $corpo = null, int $prazo = 25, ?array $arquivo = null): array
{
    if (!mercadoGestao()) throw new ErroPublico('O login do lojista ainda não foi configurado no servidor (config.php → marketplace → lojista).', 'mercado-gestao', 503);
    $c = mercadoCfg();
    $url = $c['url'] . '/api/admin/' . rawurlencode($c['integracao']) . $caminho;
    $guardado = json_decode((string) @file_get_contents(mercadoArquivoSessao()), true);
    $cookie = is_array($guardado) && is_string($guardado['cookie'] ?? null) ? $guardado['cookie'] : '';
    if ($cookie === '') $cookie = mercadoEntrar();
    [$status, $json] = mercadoHttp($metodo, $url, ['Cookie' => 'marketplace_shop=' . $cookie], $corpo, $prazo, $arquivo);
    if ($status === 401) {
        // sessão vencida: entra de novo, uma vez
        $cookie = mercadoEntrar();
        [$status, $json] = mercadoHttp($metodo, $url, ['Cookie' => 'marketplace_shop=' . $cookie], $corpo, $prazo, $arquivo);
    }
    return [$status, $json];
}

/* ---------- Conexão ---------- */

// Id da conexão (Bling) da conta: a de config.php ou a primeira que a conta tiver.
function mercadoConexao(): string
{
    static $id = null;
    if ($id !== null) return $id;
    $c = mercadoCfg();
    if (preg_match('/^' . MERCADO_ID . '$/', $c['conexao'])) return $id = $c['conexao'];
    $arquivo = pastaPrivada() . '/mercado-conexao.json';
    $g = json_decode((string) @file_get_contents($arquivo), true);
    if (is_array($g) && is_string($g['id'] ?? null) && ($g['quando'] ?? 0) > time() - 3600 && ($g['conta'] ?? '') === $c['integracao']) return $id = $g['id'];
    [$status, $json] = mercadoChave('GET', '/connections');
    $achada = is_array($json) && isset($json[0]['connectionId']) ? (string) $json[0]['connectionId'] : '';
    if ($status !== 200 || !preg_match('/^' . MERCADO_ID . '$/', $achada)) {
        throw new ErroPublico('A conta ainda não tem um marketplace conectado. Peça o link de credenciamento a quem cuida da integração.', 'mercado-conexao', 503);
    }
    @file_put_contents($arquivo, json_encode(['id' => $achada, 'conta' => $c['integracao'], 'quando' => time()]), LOCK_EX);
    return $id = $achada;
}

function mercadoBaseConexao(): string
{
    return '/connections/' . rawurlencode(mercadoConexao());
}

/* ---------- Catálogo ---------- */

// Todos os produtos, página a página. $todos = true traz também os que a vitrine esconde.
function mercadoProdutos(bool $todos): array
{
    $itens = [];
    $limite = 100;
    for ($pagina = 1; $pagina <= 60; $pagina++) {
        [$status, $d] = mercadoChave('GET', mercadoBaseConexao() . '/products?page=' . $pagina . '&limit=' . $limite . ($todos ? '&all=true' : ''));
        if ($status !== 200 || !is_array($d['items'] ?? null)) throw new RuntimeException('Marketplace: lista de produtos respondeu ' . $status);
        foreach ($d['items'] as $p) if (is_array($p)) $itens[] = $p;
        $total = (int) ($d['total'] ?? 0);
        if (!$d['items'] || count($itens) >= $total) break;
    }
    return $itens;
}

function mercadoArquivoVitrine(): string
{
    return pastaPrivada() . '/mercado-vitrine.json';
}

function mercadoLimparCache(): void
{
    @unlink(mercadoArquivoVitrine());
}

function mercadoMontarVitrine(): array
{
    [$status, $cats] = mercadoChave('GET', mercadoBaseConexao() . '/categories');
    if ($status !== 200 || !is_array($cats)) throw new RuntimeException('Marketplace: categorias responderam ' . $status);
    $produtos = mercadoProdutos(false);
    // opcionais e adicionais só de quem tem (no máximo 40 consultas por montagem)
    $consultas = 0;
    foreach ($produtos as $i => $p) {
        if (empty($p['totalOptions']) || $consultas >= 40 || !isset($p['productId'])) continue;
        $consultas++;
        try {
            [$st, $grupos] = mercadoChave('GET', mercadoBaseConexao() . '/products/' . rawurlencode((string) $p['productId']) . '/options');
            if ($st === 200 && is_array($grupos)) $produtos[$i]['options'] = $grupos;
        } catch (Throwable $e) { /* sem os opcionais, o produto continua na vitrine */ }
    }
    return [
        'categorias' => is_array($cats['categories'] ?? null) ? $cats['categories'] : [],
        'produtos' => $produtos,
        'quando' => time(),
    ];
}

// Catálogo para a loja: do arquivo enquanto estiver novo; senão busca de novo.
// Devolve null quando não há como montar e não existe cópia anterior.
function mercadoVitrine(): ?array
{
    $guardada = json_decode((string) @file_get_contents(mercadoArquivoVitrine()), true);
    $guardada = is_array($guardada) && is_array($guardada['produtos'] ?? null) ? $guardada : null;
    if ($guardada && ($guardada['quando'] ?? 0) > time() - mercadoCfg()['cacheMinutos'] * 60) return $guardada;
    try {
        $nova = mercadoMontarVitrine();
        $json = json_encode($nova, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $tmp = mercadoArquivoVitrine() . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if ($json !== false && file_put_contents($tmp, $json) !== false) rename($tmp, mercadoArquivoVitrine());
        return $nova;
    } catch (Throwable $e) {
        registrar('mercado vitrine: ' . $e->getMessage());
        return $guardada; // a última cópia, mesmo vencida, é melhor que loja vazia
    }
}

/* ---------- Pedido feito pela cliente no site ---------- */

function mercadoPedido(array $in): array
{
    $c = mercadoCfg();
    if (!$c['pedidos']) throw new ErroPublico('Os pedidos pelo site estão desligados.', 'mercado-pedidos', 503);
    $itens = [];
    foreach (array_slice(is_array($in['itens'] ?? null) ? array_values($in['itens']) : [], 0, 40) as $i) {
        $produto = is_array($i) && is_scalar($i['produto'] ?? null) ? (string) $i['produto'] : '';
        $qtd = is_array($i) ? (int) ($i['qtd'] ?? 0) : 0;
        if (!preg_match('/^' . MERCADO_ID . '$/', $produto) || $qtd < 1 || $qtd > 99) continue;
        $opcoes = [];
        foreach (array_slice(is_array($i['opcoes'] ?? null) ? array_values($i['opcoes']) : [], 0, 20) as $o) {
            $grupo = is_array($o) && is_scalar($o['grupo'] ?? null) ? (string) $o['grupo'] : '';
            $item = is_array($o) && is_scalar($o['item'] ?? null) ? (string) $o['item'] : '';
            if (preg_match('/^' . MERCADO_ID . '$/', $grupo) && preg_match('/^' . MERCADO_ID . '$/', $item)) {
                $opcoes[] = ['groupId' => $grupo, 'itemId' => $item, 'quantity' => 1];
            }
        }
        $itens[] = ['productId' => $produto, 'quantity' => $qtd, 'options' => $opcoes];
    }
    if (!$itens) throw new ErroPublico('O pedido está sem itens.', 'pedido');
    $nome = limpo($in['nome'] ?? '', 80);
    if (mb_strlen($nome) < 2) throw new ErroPublico('Informe o nome para o pedido.', 'pedido');
    $telefone = preg_replace('/\D+/', '', is_scalar($in['telefone'] ?? null) ? (string) $in['telefone'] : '') ?? '';
    $telefone = strlen($telefone) >= 10 && strlen($telefone) <= 13 ? $telefone : '';

    // preço e disponibilidade são recalculados pelo concentrador a partir do catálogo
    [$status, $p] = mercadoChave('POST', '/orders', [
        'connectionId' => mercadoConexao(),
        'identifier' => $telefone,
        'priceTableId' => null,
        'customer' => ['name' => $nome, 'document' => '', 'personType' => 'F', 'email' => '', 'phone' => $telefone],
        'items' => $itens,
        'shipping' => 0,
        'notes' => limpo($in['obs'] ?? '', 400),
    ], 40);
    if (($status !== 200 && $status !== 202) || !is_array($p)) {
        throw new ErroPublico($status >= 400 && $status < 500 ? mercadoErro($p, $status) : 'Não foi possível registrar o pedido agora.', 'pedido', $status >= 400 && $status < 500 ? 422 : 502);
    }
    if ($status === 202) registrar('mercado pedido ' . ($p['orderId'] ?? '?') . ' gravado mas não integrado: ' . ($p['error'] ?? $p['status'] ?? ''));
    return [
        'integrado' => ($p['status'] ?? '') === 'integrado',
        'pedido' => (string) ($p['orderId'] ?? ''),
        'numero' => (string) ($p['externalNumber'] ?? $p['externalOrderId'] ?? ''),
        'total' => (float) ($p['total'] ?? 0),
    ];
}

/* ---------- Gestão (a gerente, já com a sessão conferida por loja.php) ---------- */

/* O que a página pode pedir: [método, expressão do caminho, quem chama, prazo em segundos].
   "c/" no começo = dentro da conexão da loja. Nada fora desta lista passa. */
function mercadoRotas(): array
{
    $id = MERCADO_ID;
    return [
        // dados (API key): pastas 4 e 6 da coleção
        ['GET', 'info', 'chave', 25],
        ['GET', 'connections', 'chave', 25],
        ['GET', 'c/categories', 'chave', 25],
        ['GET', "c/products/$id", 'chave', 25],
        ['GET', "c/products/$id/options", 'chave', 25],
        ['GET', 'c/price-tables', 'chave', 25],
        ['GET', 'orders', 'chave', 30],
        ['GET', "orders/$id", 'chave', 25],
        ['POST', "orders/$id/retry", 'chave', 40],
        // gestão (sessão do lojista): pasta 5 da coleção
        ['POST', 'c/sync', 'lojista', 240],
        ['GET', 'c/sync', 'lojista', 25],
        ['POST', 'c/sync/stock', 'lojista', 240],
        ['DELETE', 'c/catalog', 'lojista', 60],
        ['PUT', 'c/settings', 'lojista', 25],
        ['PUT', 'c/name', 'lojista', 25],
        ['PUT', "c/products/$id/price", 'lojista', 40],
        ['POST', "c/products/$id/images-url", 'lojista', 90],
        ['PUT', "c/products/$id/images", 'lojista', 60],
        ['POST', 'c/price-tables', 'lojista', 25],
        ['GET', "c/price-tables/$id/items", 'lojista', 25],
        ['PUT', "c/price-tables/$id/items", 'lojista', 25],
        ['DELETE', "c/price-tables/$id/items/$id", 'lojista', 25],
        ['POST', 'c/price-tables/import', 'lojista', 90],
        ['POST', 'c/price-tables/lookup', 'lojista', 60],
        ['DELETE', "c/price-tables/$id", 'lojista', 25],
        ['GET', 'c/options', 'lojista', 25],
        ['POST', 'c/options', 'lojista', 25],
        ['DELETE', "c/options/$id", 'lojista', 25],
    ];
}

// Uma chamada de gestão vinda da página. Devolve [status, json].
function mercadoGerente(string $metodo, string $caminho, $corpo): array
{
    $partes = explode('?', $caminho, 2);
    $rota = $partes[0];
    $query = $partes[1] ?? '';
    if ($query !== '' && !preg_match('/^[A-Za-z0-9=&._~%-]{1,200}$/', $query)) throw new ErroPublico('Pedido inválido.', 'mercado-rota', 400);
    $achada = null;
    foreach (mercadoRotas() as $r) {
        if ($r[0] === $metodo && preg_match('#^' . $r[1] . '$#', $rota)) { $achada = $r; break; }
    }
    if (!$achada) throw new ErroPublico('Essa operação não está liberada.', 'mercado-rota', 404);

    if (strpos($rota, 'c/') === 0) {
        $destino = mercadoBaseConexao() . substr($rota, 1);
    } else {
        $destino = '/' . $rota;
        // pedidos: sempre os da conexão da loja
        if ($rota === 'orders') $query = 'connectionId=' . rawurlencode(mercadoConexao()) . ($query !== '' ? '&' . $query : '');
    }
    if ($query !== '') $destino .= '?' . $query;
    $corpo = is_array($corpo) ? $corpo : null;
    if ($achada[3] > 30) @set_time_limit($achada[3] + 30);

    try {
        [$status, $json] = $achada[2] === 'lojista'
            ? mercadoLojista($metodo, $destino, $corpo, $achada[3])
            : mercadoChave($metodo, $destino, $corpo, $achada[3]);
    } catch (ErroPublico $e) {
        // carga longa: o concentrador continua trabalhando; a página acompanha pelo progresso
        if ($e->codigoErro === 'mercado-prazo' && ($rota === 'c/sync' || $rota === 'c/sync/stock') && $metodo === 'POST') {
            return [202, ['andamento' => true]];
        }
        throw $e;
    }
    if ($metodo !== 'GET' && $rota !== 'c/price-tables/lookup') mercadoLimparCache();
    return [$status, $json];
}

// Fotos escolhidas no aparelho da gerente (data URLs): uma por vez, como "file".
function mercadoFotos(string $produto, array $imagens, bool $substituir): array
{
    if (!preg_match('/^' . MERCADO_ID . '$/', $produto)) throw new ErroPublico('Produto inválido.', 'mercado-rota');
    $imagens = array_slice(array_values($imagens), 0, 6);
    if (!$imagens) throw new ErroPublico('Escolha ao menos uma foto.', 'foto');
    @set_time_limit(240);
    $ext = ['image/webp' => 'webp', 'image/jpeg' => 'jpg', 'image/png' => 'png'];
    $ultima = null;
    foreach ($imagens as $n => $dados) {
        if (!is_string($dados) || !preg_match('/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+\/=]+)$/', $dados, $m)) {
            throw new ErroPublico('Não foi possível ler essa foto. Tente outra imagem.', 'foto');
        }
        $bytes = base64_decode($m[2], true);
        $info = $bytes ? @getimagesizefromstring($bytes) : false;
        if (!$info || !isset($ext[$info['mime']]) || strlen($bytes) > 3000000) throw new ErroPublico('Não foi possível ler essa foto. Tente outra imagem.', 'foto');
        $tmp = tempnam(sys_get_temp_dir(), 'cdf');
        if ($tmp === false || file_put_contents($tmp, $bytes) === false) throw new RuntimeException('Foto temporária não gravada');
        try {
            [$status, $json] = mercadoLojista('POST',
                mercadoBaseConexao() . '/products/' . rawurlencode($produto) . '/images?replace=' . ($substituir && $n === 0 ? 'true' : 'false'),
                null, 90, ['caminho' => $tmp, 'tipo' => $info['mime'], 'nome' => 'foto-' . ($n + 1) . '.' . $ext[$info['mime']]]);
        } finally {
            @unlink($tmp);
        }
        if ($status < 200 || $status >= 300) throw new ErroPublico(mercadoErro($json, $status), 'mercado', 502);
        $ultima = $json;
    }
    mercadoLimparCache();
    return is_array($ultima) ? $ultima : [];
}
