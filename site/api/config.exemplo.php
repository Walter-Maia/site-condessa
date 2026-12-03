<?php
/* Configuração do agendamento do Studio.

   1. Copie este arquivo para /home/siteflux/condessa-privado/config.php — pasta FORA
      de public_html, onde também ficam o banco e o registro de erros. Nenhum endereço
      da internet chega nela. (Sem essa pasta, o sistema usa api/config.php e api/dados/.)
   2. Preencha as chaves abaixo. config.php fica fora do Git.
   3. Enquanto faltar alguma chave, a página /agendamento roda em modo demonstração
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

    // Endereço público do site, sem barra no fim. Usado no aviso de pagamento do Mercado Pago.
    'urlPublica' => 'https://siteflux.com.br/condessa',

    // Opcional: e-mail que recebe um aviso quando um agendamento é pago mas não pôde
    // ser gravado na Trinks (horário ocupado no mesmo instante ou erro da API).
    'avisoEmail' => '',
];
