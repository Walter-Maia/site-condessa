<?php
/* Configuração do agendamento do Studio.

   1. Copie este arquivo para /home/siteflux/condessa-privado/config.php — pasta FORA
      de public_html, onde também ficam o banco e o registro de erros. Nenhum endereço
      da internet chega nela. (Sem essa pasta, o sistema usa api/config.php e api/dados/.)
   2. Preencha as chaves abaixo. config.php fica fora do Git.
   3. Enquanto faltar a agenda ('agenda' ou 'trinks') ou o Mercado Pago, a página /agendamento roda em modo demonstração
      (horários fictícios, Pix simulado, nada gravado na Trinks).

   Trinks: o token é pedido pelo Fale Conosco da Trinks e depois aparece em
   https://www.trinks.com/MinhaArea/MeuCadastro (seção "Token de API Pessoal").
   O estabelecimentoId aparece nas respostas da API e no backoffice.

   Mercado Pago: Seu negócio > Configurações > Credenciais (Access Token de produção).
   Em "Webhooks", cadastre a URL  <urlPublica>/api/index.php?acao=webhook  com o evento
   "Pagamentos" e copie a assinatura secreta para webhookSecret. */

return [
    'trinks' => [
        'token' => '',
        'estabelecimentoId' => '',
    ],
    // Agenda pelo concentrador do OdinChat (coleção em /postman/Scheduling): fica na frente
    // da Trinks, com cache, e economiza a cota de 5.000 consultas por mês. Com url +
    // integracao + apiKey preenchidos, o bloco 'trinks' acima deixa de ser usado.
    //   apiKey   a chave sch_... da conta (gerar outra derruba a anterior)
    //   conexao  opcional: id da unidade; vazio = a primeira da conta
    'agenda' => [
        'url' => 'https://api-services.odinchat.com.br/scheduling',
        'integracao' => '',
        'apiKey' => '',
        'conexao' => '',
    ],
    'mercadopago' => [
        'accessToken' => '',
        'webhookSecret' => '',
    ],

    // Senha da página /gerente (catálogo do Shop e regras da agenda). Pode ser a senha
    // em texto ou o resultado de password_hash(). Vazia = a gerência fica em modo
    // demonstração: o que for cadastrado vale só no navegador de quem cadastrou.
    'gerente' => [
        'senha' => '',
    ],

    // Loja ligada ao Bling pelo concentrador de marketplaces (coleção em /postman).
    // Com url + integracao + apiKey, os produtos, preços, fotos e estoque do Shop passam
    // a vir do Bling e os pedidos feitos no site são gravados lá. Vazio = loja como antes.
    //   apiKey   a chave mkt_... da conta (quem cuida do concentrador gera; gerar outra
    //            derruba a anterior, então use a que já estiver em uso)
    //   lojista  usuário e senha do lojista no concentrador: libera, na gerência,
    //            sincronizar, mudar preço, fotos, tabelas de preço e opcionais
    //   conexao  opcional: id da conexão; vazio = a primeira da conta
    'marketplace' => [
        'url' => 'https://api-services.odinchat.com.br/marketplace',
        'integracao' => '',
        'apiKey' => '',
        'lojista' => ['usuario' => '', 'senha' => ''],
        'conexao' => '',
        'cacheMinutos' => 5,   // por quanto tempo a loja reaproveita o catálogo buscado
        'pedidos' => true,     // false = o site não grava pedidos no Bling (só WhatsApp)
    ],

    // Endereço público do site, sem barra no fim. Usado no aviso de pagamento do Mercado Pago.
    'urlPublica' => 'https://siteflux.com.br/condessa',

    // Opcional: e-mail que recebe um aviso quando um agendamento é pago mas não pôde
    // ser gravado na Trinks (horário ocupado no mesmo instante ou erro da API).
    'avisoEmail' => '',
];
