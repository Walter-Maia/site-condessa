/* Catálogo do Shop: uma fonte só para a loja (shop.js) e para a gerência (gerente.js).

   Estrutura:
     pontos   = as abas da loja (Olhos, Rosto, Perfumes...), cada uma com os seus tópicos
     produtos = cada produto pertence a um ponto e a um tópico

   Onde fica guardado:
   - real: no servidor (api/loja.php), quando a senha da gerente está em config.php.
     Vale para todas as visitantes.
   - demonstração: sem servidor ou sem senha configurada. O que a gerente cadastra
     fica só neste navegador (localStorage). Abrindo os arquivos direto do
     computador (file://) é sempre demonstração.

   SEMENTE é o catálogo inicial. Os produtos com exemplo: true são fictícios, para
   mostrar a organização; os outros vieram do catálogo anterior da loja. */
(function () {
  'use strict';

  var API = 'api/loja.php';
  var CHAVE_LOCAL = 'condessa-loja-v1';
  var CHAVE_TOKEN = 'condessa-gerente';

  var P = function (ponto, topico, id, nome, preco, desc, extra) {
    var p = { id: id, ponto: ponto, topico: topico, nome: nome, marca: '', preco: preco, desc: desc, pontos: [], selo: '', img: '', ativo: true, estoque: 10, exemplo: true };
    for (var k in (extra || {})) p[k] = extra[k];
    return p;
  };
  var real = function (extra) { extra.exemplo = false; return extra; };

  /* Agenda do Studio. Os procedimentos ficam em assets/data/agenda.json; aqui fica só o
     que a gerente muda por cima deles:
     modos[id]    = 'online' | 'whatsapp' | 'avaliacao' | 'oculto', quando difere do modo de
                    agenda.json (lá, sem o campo modo = agenda online).
     servicos[id] = nome, sub, desc, preco, minutos, img, trinksId, aPartir e semPreco
                    editados. Um id que não existe em agenda.json é um procedimento criado
                    na gerência e também leva cat.
     avaliacao    = o horário de avaliação que a cliente paga antes; trinksId é o serviço
                    "Avaliação" cadastrado na Trinks (sem ele, no modo real, vai para o WhatsApp). */
  var AGENDA = {
    avaliacao: { preco: 50, minutos: 30, abate: true, trinksId: 0 },
    modos: {},
    servicos: {}
  };
  var MODOS = ['online', 'whatsapp', 'avaliacao', 'oculto'];
  var IMG_SERVICO = /^(assets\/img\/proc-[a-z0-9-]+\.webp|loja\/[a-f0-9]{16}\.(webp|jpg|png)|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+\/=]+)$/;

  var SEMENTE = {
    rev: 0,
    agenda: AGENDA,
    pontos: [
      { id: 'olhos', nome: 'Olhos', topicos: [
        { id: 'sombra', nome: 'Sombra' },
        { id: 'lapis', nome: 'Lápis' },
        { id: 'delineador', nome: 'Delineador' },
        { id: 'cilios', nome: 'Cílios' },
        { id: 'mascara-cilios', nome: 'Máscara de cílios' },
        { id: 'cola-cilios', nome: 'Cola de cílios' }
      ] },
      { id: 'rosto', nome: 'Rosto', topicos: [
        { id: 'pre-pos', nome: 'Pré e pós-maquiagem' },
        { id: 'base', nome: 'Base' },
        { id: 'corretivo', nome: 'Corretivo' },
        { id: 'po', nome: 'Pó' },
        { id: 'contorno', nome: 'Contorno' },
        { id: 'iluminador', nome: 'Iluminador' },
        { id: 'blush', nome: 'Blush' }
      ] },
      { id: 'sobrancelhas', nome: 'Sobrancelhas', topicos: [
        { id: 'gel', nome: 'Gel de sobrancelhas' },
        { id: 'lapis', nome: 'Lápis de sobrancelhas' },
        { id: 'pasta', nome: 'Pasta de preenchimento' }
      ] },
      { id: 'skincare', nome: 'Skin care', topicos: [
        { id: 'demaquilante', nome: 'Demaquilante' },
        { id: 'hidratante', nome: 'Hidratante' },
        { id: 'esfoliante', nome: 'Esfoliante' },
        { id: 'mascaras', nome: 'Máscaras' }
      ] },
      { id: 'acessorios', nome: 'Acessórios', topicos: [
        { id: 'pinceis', nome: 'Pincéis' },
        { id: 'puff', nome: 'Puff' },
        { id: 'esponjas', nome: 'Esponjas' }
      ] },
      { id: 'corporal', nome: 'Corporal', topicos: [
        { id: 'hidratantes', nome: 'Hidratantes' },
        { id: 'esfoliantes', nome: 'Esfoliantes' },
        { id: 'oleos', nome: 'Óleos' }
      ] },
      { id: 'perfumes', nome: 'Perfumes', topicos: [
        { id: 'brand-collection', nome: 'Brand Collection 25 ml' },
        { id: 'arabe', nome: 'Árabe original' },
        { id: 'body-splash', nome: 'Body splash' }
      ] },
      { id: 'labios', nome: 'Lábios', topicos: [
        { id: 'batom', nome: 'Batom' },
        { id: 'lip-oil', nome: 'Gloss e lip oil' }
      ] },
      { id: 'kits', nome: 'Kits', topicos: [
        { id: 'presente', nome: 'Kits presente' }
      ] }
    ],
    produtos: [
      /* ---------- Olhos ---------- */
      P('olhos', 'sombra', 'paleta-nude-classico', 'Paleta de sombras Nude Clássico', 79.9,
        'Doze tons neutros, do bege ao marrom profundo, para o esfumado do dia a dia e o da festa.',
        { pontos: ['Acabamentos matte e cintilante', 'Alta pigmentação'], selo: 'Novidade' }),
      P('olhos', 'sombra', 'sombra-liquida-champagne', 'Sombra líquida Champagne', 34.9,
        'Brilho molhado que seca rápido e não acumula na pálpebra.',
        { pontos: ['Aplicador de esponja', 'Pode ser usada sozinha ou por cima de outra sombra'] }),
      P('olhos', 'lapis', 'lapis-olho-preto', 'Lápis de olho preto retrátil', 19.9,
        'Preto intenso, macio na linha d’água e sem precisar apontar.',
        { pontos: ['Ponta retrátil', 'Longa duração'] }),
      P('olhos', 'lapis', 'lapis-olho-marrom', 'Lápis de olho marrom esfumável', 22.9,
        'Marrom quente com esfumador na outra ponta, para um olhar mais suave.',
        { pontos: ['Esfumador embutido'] }),
      P('olhos', 'delineador', 'delineador-ponta-fina', 'Delineador líquido ponta fina', 29.9,
        'Traço preciso do fininho ao gatinho marcado.',
        { pontos: ['Pincel de ponta fina', 'Secagem rápida'] }),
      P('olhos', 'delineador', 'delineador-caneta', 'Delineador em caneta à prova d’água', 36.9,
        'Firmeza de caneta para quem está começando e durabilidade para o dia inteiro.',
        { pontos: ['À prova d’água', 'Ponta de feltro'] }),
      P('olhos', 'cilios', 'cilios-fio-a-fio', 'Cílios postiços Fio a Fio natural', 24.9,
        'Efeito natural, daqueles que parecem seus.',
        { pontos: ['Haste transparente', 'Reutilizáveis'] }),
      P('olhos', 'cilios', 'cilios-volume-5d', 'Cílios postiços Volume 5D', 29.9,
        'Volume e curvatura para maquiagem de festa e de noiva.',
        { estoque: 2, pontos: ['Fios em camadas', 'Reutilizáveis'] }),
      P('olhos', 'mascara-cilios', 'mascara-panda', 'Máscara de cílios Panda', 44.9,
        'Volume nos cílios sem bagunça na hora de tirar: forma uma película nos fios e sai com água morna.',
        real({ marca: 'Dailus', img: 'prod-mascara.webp', pontos: ['Sem o famoso efeito panda', 'Remoção prática com água morna'], fala: 'Volume sem o efeito panda. Boa escolha!' })),
      P('olhos', 'mascara-cilios', 'mascara-alongamento', 'Máscara de cílios Alongamento Extra', 39.9,
        'Escova fina que separa e alonga fio a fio.',
        { pontos: ['Não borra', 'Efeito alongado'] }),
      P('olhos', 'cola-cilios', 'cola-cilios-transparente', 'Cola de cílios transparente', 18.9,
        'Seca transparente e segura o dia todo.',
        { pontos: ['Aplicador em pincel', 'Não deixa resíduo'] }),
      P('olhos', 'cola-cilios', 'cola-cilios-preta', 'Cola de cílios preta longa duração', 21.9,
        'A cola preta some no delineado e disfarça a haste do postiço.',
        { estoque: 0, pontos: ['Fixação por até 16 horas'] }),

      /* ---------- Rosto ---------- */
      P('rosto', 'pre-pos', 'balance-cream', 'Balance Cream', 59.9,
        'Preparador de pele que virou queridinho do momento por aqui.',
        real({ marca: 'Make More', img: 'prod-balance.webp', pontos: ['Repõe a hidratação', 'Minimiza os poros', 'Dermatologicamente testado'] })),
      P('rosto', 'pre-pos', 'hidratante-pre-make', 'Hidratante facial pré-make', 42.9,
        'Hidrata sem pesar e deixa a pele pronta para receber a base.',
        { pontos: ['Toque seco', 'Absorção rápida'] }),
      P('rosto', 'pre-pos', 'primer-blur', 'Primer blur matte', 49.9,
        'Disfarça poros e controla o brilho antes da maquiagem.',
        { pontos: ['Efeito blur', 'Para pele mista a oleosa'] }),
      P('rosto', 'pre-pos', 'fixador-real-fix', 'Fixador de maquiagem Real Fix', 54.9,
        'Para quem diz que a maquiagem não dura: a solução vai no final da make.',
        real({ marca: 'Vizzela', img: 'prod-fixador.webp', pontos: ['Bruma fixadora em spray'] })),
      P('rosto', 'base', 'base-liquida', 'Base líquida', 69.9,
        'Bases de marcas brasileiras em vários tons de pele. Na loja, a equipe ajuda a acertar a cor.',
        real({ marca: 'Mascavo e outras marcas', img: 'prod-base.webp', pontos: ['Informe o seu tom ao finalizar'],
          pergunta: { rotulo: 'Tom', txt: 'Qual o seu tom de *base*? Se tiver dúvida, a equipe ajuda a acertar a cor.', opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda'] } })),
      P('rosto', 'base', 'base-matte', 'Base matte alta cobertura', 64.9,
        'Cobertura alta e acabamento sequinho, que segura a oleosidade.',
        { pontos: ['Acabamento matte', 'Longa duração'],
          pergunta: { rotulo: 'Tom', txt: 'Qual o seu tom para a *base matte*?', opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda'] },
          // exemplo de cartela: cada variação vira uma amostra de cor na página do produto
          variacoes: [{ nome: 'Claro 01', cor: '#f1d3b8' }, { nome: 'Claro 02', cor: '#e6c09c' }, { nome: 'Médio 03', cor: '#d4a57c' },
            { nome: 'Médio 04', cor: '#c28e64' }, { nome: 'Escuro 05', cor: '#9c6a45' }, { nome: 'Escuro 06', cor: '#6f4630' }] }),
      P('rosto', 'base', 'base-stick', 'Base stick cremosa', 58.9,
        'Em bastão: prática para a bolsa e fácil de construir a cobertura.',
        { pontos: ['Cobertura média a alta', 'Serve também para contornar'],
          pergunta: { rotulo: 'Tom', txt: 'Qual o seu tom para a *base stick*?', opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda'] } }),
      P('rosto', 'corretivo', 'corretivo-latika', 'Corretivo líquido Latika', 39.9,
        'O item que a Kelly, da nossa equipe, levaria para a vida toda.',
        real({ marca: 'Latika', img: 'prod-corretivo.webp', pontos: ['Consulte os tons disponíveis'], fala: 'O corretivo que a Kelly, da nossa equipe, levaria para a vida toda!',
          pergunta: { rotulo: 'Tom', txt: 'E o tom do *corretivo Latika*?', opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda'] } })),
      P('rosto', 'corretivo', 'corretivo-bastao', 'Corretivo em bastão', 27.9,
        'Cobre olheiras e manchinhas com um toque só.',
        { pontos: ['Textura cremosa', 'Alta cobertura'] }),
      P('rosto', 'po', 'po-solto-translucido', 'Pó solto translúcido', 39.9,
        'Sela a maquiagem sem alterar a cor da base.',
        { pontos: ['Ideal para a técnica baking', 'Efeito aveludado'] }),
      P('rosto', 'po', 'po-compacto-matte', 'Pó compacto matte', 34.9,
        'O retoque que vai na bolsa: tira o brilho em segundos.',
        { pontos: ['Com espelho e esponja'] }),
      P('rosto', 'contorno', 'paleta-contorno', 'Paleta de contorno Fran', 119.9,
        'Se fosse para escolher um único item de maquiagem para a vida toda, a Tamires ficaria com esta paleta.',
        real({ marca: 'Fran by Franciny Ehlke', img: 'prod-paleta.webp', selo: 'Queridinho', pontos: ['Tons para iluminar e contornar', 'Textura cremosa, fácil de esfumar'], fala: 'A paleta preferida da Tamires! ✨' })),
      P('rosto', 'contorno', 'bronzer-ruby', 'Bronzer Ruby Kisses', 49.9,
        'Efeito bronzeado elegante, que realça os contornos e dá acabamento à pele.',
        real({ marca: 'Ruby Kisses', img: 'prod-bronzer.webp', pontos: ['Cor usada nos nossos vídeos: Banho de Sol'] })),
      P('rosto', 'contorno', 'contorno-bastao', 'Contorno em bastão', 32.9,
        'Desenha e esfuma: contorno rápido para o dia a dia.',
        { pontos: ['Textura cremosa', 'Fácil de esfumar com esponja'] }),
      P('rosto', 'iluminador', 'iluminador-liquido-dourado', 'Iluminador líquido Dourado', 36.9,
        'Ponto de luz dourado para as têmporas, o nariz e o arco do cupido.',
        { pontos: ['Pode ser misturado à base', 'Brilho fino, sem glitter'] }),
      P('rosto', 'iluminador', 'iluminador-perola', 'Iluminador compacto Pérola', 33.9,
        'Brilho perolado que acende a pele na medida.',
        { pontos: ['Textura fina', 'Construível'] }),
      P('rosto', 'blush', 'blush-liquido', 'Blush líquido Glossy rosa coral', 34.9,
        'Tom rosa coral com brilho dourado e pigmentação na medida.',
        real({ img: 'prod-blush.webp', pontos: ['Fórmula vegana com vitamina E', 'Multifuncional: rosto, lábios e olhos', 'Aplicador cushion com trava contra vazamentos'] })),

      /* ---------- Sobrancelhas ---------- */
      P('sobrancelhas', 'gel', 'gel-sobrancelha-incolor', 'Gel fixador de sobrancelhas incolor', 24.9,
        'Penteia e segura os fios no lugar o dia todo.',
        { pontos: ['Efeito brow lamination', 'Não esfarela'] }),
      P('sobrancelhas', 'gel', 'gel-sobrancelha-cor', 'Gel de sobrancelhas com cor', 29.9,
        'Preenche, dá cor e fixa em um passo só.',
        { pontos: ['Escovinha pequena, pega fio a fio'],
          pergunta: { rotulo: 'Cor', txt: 'Qual cor do *gel de sobrancelhas* combina com você?', opcoes: ['Loiro', 'Castanho claro', 'Castanho escuro', 'Quero ajuda'] } }),
      P('sobrancelhas', 'lapis', 'lapis-sobrancelha-escovinha', 'Lápis de sobrancelhas com escovinha', 19.9,
        'Desenha os fios e penteia com a escovinha da outra ponta.',
        { pontos: ['Ponta firme, traço natural'] }),
      P('sobrancelhas', 'lapis', 'lapis-sobrancelha-ponta-fina', 'Lápis de sobrancelhas retrátil ponta fina', 26.9,
        'Ponta ultrafina para imitar fio por fio.',
        { pontos: ['Retrátil', 'Não precisa apontar'] }),
      P('sobrancelhas', 'pasta', 'pasta-preenchimento', 'Pasta de sobrancelhas para preenchimento', 34.9,
        'Preenche as falhas e define o desenho com acabamento natural.',
        { pontos: ['Alta fixação', 'Rende muito: um pouquinho já resolve'], selo: 'Preenchimento',
          pergunta: { rotulo: 'Tom', txt: 'Qual tom da *pasta de sobrancelhas* você quer?', opcoes: ['Claro', 'Médio', 'Escuro', 'Quero ajuda'] } }),

      /* ---------- Skin care ---------- */
      P('skincare', 'demaquilante', 'agua-micelar', 'Água micelar 5 em 1', 32.9,
        'Limpa, demaquila e tonifica sem enxágue.',
        { pontos: ['Para todos os tipos de pele', 'Sem álcool'] }),
      P('skincare', 'demaquilante', 'demaquilante-bifasico', 'Demaquilante bifásico', 29.9,
        'Remove até máscara à prova d’água sem esfregar.',
        { pontos: ['Agite antes de usar'] }),
      P('skincare', 'hidratante', 'hidratante-gel', 'Hidratante facial em gel', 44.9,
        'Hidratação leve, com sensação fresquinha na pele.',
        { pontos: ['Toque seco', 'Para pele mista a oleosa'] }),
      P('skincare', 'hidratante', 'serum-hialuronico', 'Sérum hidratante com ácido hialurônico', 59.9,
        'Pele com viço e mais preenchida já nas primeiras aplicações.',
        { pontos: ['Uso de manhã e à noite'] }),
      P('skincare', 'esfoliante', 'esfoliante-facial', 'Esfoliante facial suave', 34.9,
        'Renova a pele sem agredir. Para usar uma ou duas vezes por semana.',
        { pontos: ['Microesferas finas'] }),
      P('skincare', 'mascaras', 'mascara-argila-rosa', 'Máscara facial de argila rosa', 27.9,
        'Controla a oleosidade e devolve a maciez.',
        { pontos: ['Deixe agir por 10 minutos'] }),
      P('skincare', 'mascaras', 'mascara-tecido', 'Máscara facial em tecido', 9.9,
        'O mimo de 15 minutos antes de uma maquiagem especial.',
        { estoque: 3, pontos: ['Uso único', 'Várias opções na loja'] }),

      /* ---------- Acessórios ---------- */
      P('acessorios', 'pinceis', 'kit-pinceis', 'Kit de pincéis para esfumado', 89.9,
        'Pincéis para os mais diversos esfumados nos olhos.',
        real({ img: 'prod-pinceis.webp', pontos: ['Formatos para depositar, esfumar e detalhar'] })),
      P('acessorios', 'pinceis', 'pincel-kabuki', 'Pincel kabuki para base', 34.9,
        'Cerdas densas e macias para base sem marcas.',
        { pontos: ['Cerdas sintéticas'] }),
      P('acessorios', 'puff', 'puff-aveludado', 'Puff de pó aveludado', 14.9,
        'Para aplicar e selar o pó solto com acabamento de profissional.',
        { pontos: ['Lavável'] }),
      P('acessorios', 'puff', 'puff-triangular', 'Puff triangular (kit com 2)', 19.9,
        'O formato alcança o cantinho dos olhos e as laterais do nariz.',
        { pontos: ['Com alça de fita', 'Lavável'] }),
      P('acessorios', 'esponjas', 'esponja', 'Esponja de maquiagem', 19.9,
        'Esponja antiga acumula resíduos e oleosidade. Trocar faz diferença no acabamento da pele.',
        real({ img: 'prod-esponja.webp', pontos: ['Para base, corretivo e produtos cremosos'] })),
      P('acessorios', 'esponjas', 'esponja-chanfrada', 'Esponja gota chanfrada', 16.9,
        'O lado chanfrado ajuda no contorno e no corretivo.',
        { pontos: ['Use úmida para um acabamento natural'] }),

      /* ---------- Corporal ---------- */
      P('corporal', 'hidratantes', 'hidratante-corporal-baunilha', 'Hidratante corporal Baunilha', 39.9,
        'Pele macia e perfumada por horas.',
        { pontos: ['Absorção rápida', '200 ml'] }),
      P('corporal', 'hidratantes', 'manteiga-karite', 'Manteiga corporal Karité', 46.9,
        'Nutrição intensa para as áreas mais ressecadas.',
        { pontos: ['Textura rica', 'Para cotovelos, joelhos e pés'] }),
      P('corporal', 'esfoliantes', 'esfoliante-acucar-coco', 'Esfoliante corporal Açúcar e Coco', 36.9,
        'Remove as células mortas e deixa a pele lisinha.',
        { pontos: ['Para usar no banho'] }),
      P('corporal', 'oleos', 'oleo-amendoas', 'Óleo corporal Amêndoas', 34.9,
        'Clássico para depois do banho, com a pele ainda úmida.',
        { pontos: ['Hidratação prolongada'] }),
      P('corporal', 'oleos', 'oleo-bifasico', 'Óleo bifásico perfumado', 42.9,
        'Hidrata e perfuma, com toque sequinho.',
        { estoque: 0, pontos: ['Agite antes de usar'] }),

      /* ---------- Perfumes ---------- */
      P('perfumes', 'brand-collection', 'brand-collection', 'Perfume Brand Collection 25 ml', 79.9,
        'Fragrâncias inspiradas em clássicos da perfumaria, para estar sempre cheirosa.',
        real({ marca: 'Brand Collection', img: 'prod-brand.webp', pontos: ['Frasco de 25 ml', 'Informe a numeração desejada ao finalizar'],
          pergunta: { rotulo: 'Numeração', txt: 'Qual numeração do *Brand Collection* você quer? Se não souber, a equipe indica pelo perfume de que você gosta.', opcoes: ['Quero indicação'] } })),
      P('perfumes', 'arabe', 'perfume-arabe', 'Perfume árabe', 189.9,
        'Fragrâncias marcantes, daquelas que não passam despercebidas. Informe a referência desejada ao finalizar.',
        real({ marca: 'Perfumes árabes', img: 'prod-perfume-arabe.webp', selo: 'Importado', pontos: ['Para começar: A017, A002 e A024', 'Masculinos: A032, 005 e 443', 'Peça ajuda para escolher pelo WhatsApp'],
          fala: 'Perfume árabe anotado! Na hora de fechar eu pergunto a referência.',
          pergunta: { rotulo: 'Referência', txt: 'Qual referência do *perfume árabe* você quer? Para começar, as queridinhas são A017, A002 e A024.', opcoes: ['A017', 'A002', 'A024', 'A032', '005', '443', 'Quero ajuda'] } })),
      P('perfumes', 'body-splash', 'body-splash-frutas-vermelhas', 'Body splash Frutas Vermelhas', 39.9,
        'Leve e docinho, para reaplicar ao longo do dia.',
        { pontos: ['200 ml'] }),
      P('perfumes', 'body-splash', 'body-splash-vanilla', 'Body splash Vanilla', 39.9,
        'Baunilha cremosa, o cheirinho que todo mundo pergunta qual é.',
        { pontos: ['200 ml'] }),

      /* ---------- Lábios ---------- */
      P('labios', 'batom', 'batom-vermelho', 'Batom vermelho', 32.9,
        'Um batom vermelho tem um impacto belíssimo. Clássico para olho neutro e boca marcada.',
        real({ img: 'prod-batom.webp', pontos: ['Consulte as marcas e acabamentos disponíveis'],
          pergunta: { rotulo: 'Acabamento', txt: 'Para o *batom vermelho*: prefere acabamento matte ou cremoso?', opcoes: ['Matte', 'Cremoso', 'Tanto faz'] } })),
      P('labios', 'lip-oil', 'lip-oil-ruby', 'Lip Oil Ruby Kisses', 29.9,
        'Lábios macios, hidratados e com brilho para o dia a dia.',
        real({ marca: 'Ruby Kisses', img: 'prod-lip-oil.webp', selo: '4 cores', pontos: ['Quatro cores disponíveis', 'Diga a cor escolhida ao finalizar o pedido'],
          pergunta: { rotulo: 'Cor', txt: 'O *Lip Oil* tem quatro cores. Qual você quer? Pode escrever aqui ou decidir no atendimento.', opcoes: ['Escolho no atendimento'] } })),

      /* ---------- Kits ---------- */
      P('kits', 'presente', 'kit-presente', 'Kit presente Condessa', 149.9,
        'Kits pensados para presentear em datas especiais, com beleza, carinho e perfume.',
        real({ img: 'prod-kit.webp', selo: 'Presente', pontos: ['Montagem conforme a data e a disponibilidade', 'Retirada na loja ou entrega'],
          pergunta: { rotulo: 'Ocasião', txt: 'O *kit presente* é para qual ocasião?', opcoes: ['Aniversário', 'Natal', 'Dia das Mães', 'Outra'] } }))
    ]
  };

  /* ===================================================================== */

  var modo = 'demo';
  // servidor no ar, mas a gerente ainda não criou a senha
  var semSenha = false;

  var estoqueSemente = {};
  SEMENTE.produtos.forEach(function (p) { estoqueSemente[p.id] = p.estoque; });

  var copia = function (o) { return JSON.parse(JSON.stringify(o)); };

  var slug = function (s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  };

  // id novo a partir do nome, sem repetir os que já existem
  var novoId = function (nome, usados) {
    var base = slug(nome) || 'item';
    var id = base;
    var n = 2;
    while (usados.indexOf(id) >= 0) id = base + '-' + n++;
    return id;
  };

  // Garante o formato, venha de onde vier (servidor, navegador ou semente).
  var normalizar = function (c) {
    if (!c || !Array.isArray(c.pontos) || !Array.isArray(c.produtos)) return copia(SEMENTE);
    c.rev = Number(c.rev) || 0;
    var ag = c.agenda && typeof c.agenda === 'object' ? c.agenda : copia(AGENDA);
    var av = ag.avaliacao || {};
    var modos = {};
    for (var id in (ag.modos || {})) if (MODOS.indexOf(ag.modos[id]) >= 0) modos[id] = ag.modos[id];
    var servicos = {};
    for (var sid in (ag.servicos || {})) {
      var x = ag.servicos[sid];
      if (!x || typeof x !== 'object' || !/^[a-z0-9-]{1,60}$/.test(sid)) continue;
      var a = {};
      ['nome', 'sub', 'desc', 'cat'].forEach(function (k) { if (typeof x[k] === 'string') a[k] = x[k]; });
      ['preco', 'minutos', 'trinksId'].forEach(function (k) { if (isFinite(Number(x[k])) && x[k] !== '' && x[k] !== null && x[k] !== undefined) a[k] = Math.max(0, Number(x[k])); });
      ['aPartir', 'semPreco'].forEach(function (k) { if (typeof x[k] === 'boolean') a[k] = x[k]; });
      if (typeof x.img === 'string' && IMG_SERVICO.test(x.img)) a.img = x.img;
      servicos[sid] = a;
    }
    c.agenda = {
      avaliacao: {
        preco: Math.max(0, Number(av.preco) || 0),
        minutos: Math.max(10, Math.round(Number(av.minutos) || 30)),
        abate: av.abate !== false,
        trinksId: Math.max(0, Math.round(Number(av.trinksId) || 0))
      },
      modos: modos,
      servicos: servicos
    };
    c.pontos = c.pontos.filter(function (p) { return p && p.id && p.nome; });
    c.pontos.forEach(function (p) {
      p.topicos = Array.isArray(p.topicos) ? p.topicos.filter(function (t) { return t && t.id && t.nome; }) : [];
    });
    c.produtos = c.produtos.filter(function (p) { return p && p.id && p.nome; });
    c.produtos.forEach(function (p) {
      p.preco = Number(p.preco) || 0;
      p.marca = p.marca || '';
      p.desc = p.desc || '';
      p.selo = p.selo || '';
      p.img = p.img || '';
      p.pontos = Array.isArray(p.pontos) ? p.pontos : [];
      p.ativo = p.ativo !== false;
      // estoque: número = unidades (0 = esgotado); null = sem controle.
      // Catálogo guardado antes de existir estoque: assume o valor da semente.
      if (p.estoque === undefined) p.estoque = estoqueSemente[p.id] !== undefined ? estoqueSemente[p.id] : null;
      p.estoque = typeof p.estoque === 'number' && p.estoque >= 0 ? Math.floor(p.estoque) : null;
      if (p.pergunta && !(p.pergunta.rotulo && p.pergunta.txt && Array.isArray(p.pergunta.opcoes) && p.pergunta.opcoes.length)) delete p.pergunta;
      // cores ou tons: nome, cor (#rrggbb) e foto opcional de cada um
      p.variacoes = (Array.isArray(p.variacoes) ? p.variacoes : []).filter(function (v) { return v && v.nome; }).slice(0, 30).map(function (v) {
        return { nome: String(v.nome).slice(0, 40), cor: /^#[0-9a-f]{6}$/i.test(v.cor || '') ? v.cor.toLowerCase() : '', img: typeof v.img === 'string' ? v.img : '' };
      });
    });
    return c;
  };

  /* ---------- Loja ligada ao marketplace (Bling, pelo concentrador) ----------
     O servidor manda as categorias e os produtos como vêm da API; aqui eles viram
     pontos (categorias de cima), tópicos (as de dentro) e produtos da loja. */
  var mercado = null;    // { gestao, pedidos } quando os produtos vêm do marketplace
  var agendaLigada = false; // agenda do Studio pelo concentrador (a gerência ganha a aba Agenda)
  var localSalvo = null; // catálogo guardado no servidor (pontos e produtos de antes + agenda)

  var semTags = function (s) {
    return String(s || '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  };

  var daVitrine = function (v) {
    var cats = (v && v.categorias) || [];
    var porId = {};
    cats.forEach(function (c) { if (c && c.categoryId != null) porId[String(c.categoryId)] = c; });
    var pai = function (c) { return c.parentCategoryId != null ? porId[String(c.parentCategoryId)] : null; };
    // de uma categoria até a de cima: [raiz, filha da raiz no caminho]
    var caminho = function (c) {
      var trilha = [c];
      for (var n = 0, p = pai(c); p && n < 12; n++, p = pai(p)) trilha.unshift(p);
      return trilha;
    };
    var pontos = [];
    var pontoDe = {};   // id da categoria raiz → ponto
    var idsPontos = [];
    var abrirPonto = function (chave, nome) {
      if (!pontoDe[chave]) {
        var id = novoId(nome, idsPontos);
        idsPontos.push(id);
        pontoDe[chave] = { id: id, nome: nome, topicos: [], chaves: {} };
        pontos.push(pontoDe[chave]);
      }
      return pontoDe[chave];
    };
    var abrirTopico = function (pt, chave, nome) {
      if (!pt.chaves[chave]) {
        var id = novoId(nome, pt.topicos.map(function (t) { return t.id; }));
        pt.chaves[chave] = { id: id, nome: nome };
        pt.topicos.push(pt.chaves[chave]);
      }
      return pt.chaves[chave];
    };
    // as categorias de cima abrem os pontos na ordem em que vieram
    cats.forEach(function (c) { if (c && c.categoryId != null && !pai(c)) abrirPonto('c' + c.categoryId, String(c.description || 'Produtos')); });

    var porNome = {};
    cats.forEach(function (c) { if (c && c.description && !porNome[c.description]) porNome[c.description] = c; });
    var usados = [];
    var produtos = [];
    ((v && v.produtos) || []).forEach(function (m) {
      if (!m || m.productId == null || !m.name) return;
      var c = (m.categoryId != null && porId[String(m.categoryId)]) || (m.categoryName && porNome[m.categoryName]) || null;
      var pt, tp;
      if (c) {
        var trilha = caminho(c);
        pt = abrirPonto('c' + trilha[0].categoryId, String(trilha[0].description || 'Produtos'));
        tp = trilha[1] ? abrirTopico(pt, 'c' + trilha[1].categoryId, String(trilha[1].description || 'Geral'))
          : abrirTopico(pt, 'raiz', 'Geral');
      } else {
        pt = abrirPonto('sem', 'Outros');
        tp = abrirTopico(pt, 'raiz', 'Geral');
      }
      var id = novoId('m-' + m.productId, usados);
      usados.push(id);
      var fotos = Array.isArray(m.images) ? m.images.filter(function (u) { return typeof u === 'string' && /^https?:\/\//.test(u); }) : [];
      var estoque = null;
      if (m.available === false) estoque = 0;
      else if (!m.outOfStock && Number(m.stock) > 0) estoque = Math.floor(Number(m.stock));
      var p = {
        id: id, mkt: String(m.productId), ponto: pt.id, topico: tp.id,
        nome: String(m.name), marca: m.brand ? String(m.brand) : '', codigo: m.code ? String(m.code) : '',
        preco: Number(m.price) || 0, precoOrigem: Number(m.sourcePrice != null ? m.sourcePrice : m.price) || 0,
        tabela: m.priceTable ? String(m.priceTable) : '',
        desc: semTags(m.description), pontos: [], selo: '', img: fotos[0] || '', fotos: fotos,
        ativo: true, estoque: estoque, opcionais: Array.isArray(m.options) ? m.options : []
      };
      // escolha única (cor, tamanho…): o chat pergunta antes de fechar o pedido
      var g = p.opcionais.filter(function (x) { return x && x.maxChoices === 1 && Array.isArray(x.items) && x.items.length; })[0];
      if (g) {
        var itens = {};
        var nomes = [];
        g.items.forEach(function (i) { if (i && i.name && i.active !== false && !itens[i.name]) { itens[i.name] = String(i.itemId); nomes.push(String(i.name)); } });
        if (nomes.length) p.pergunta = { rotulo: String(g.name || 'Opção'), txt: 'Qual opção de ' + String(g.name || 'opção').toLowerCase() + ' você prefere?', opcoes: nomes, grupo: String(g.groupId), itens: itens };
      }
      produtos.push(p);
    });
    pontos = pontos.filter(function (pt) { return produtos.some(function (p) { return p.ponto === pt.id; }); });
    pontos.forEach(function (pt) {
      delete pt.chaves;
      // categoria sem subcategorias: o único tópico leva o nome dela
      if (pt.topicos.length === 1 && pt.topicos[0].nome === 'Geral') pt.topicos[0].nome = pt.nome;
    });
    return { pontos: pontos, produtos: produtos };
  };

  // Catálogo da loja com os produtos do marketplace e a agenda guardada à parte.
  var comMercado = function (vitrine, base) {
    var m = daVitrine(vitrine);
    var c = normalizar({ rev: base.rev, agenda: base.agenda, pontos: m.pontos, produtos: m.produtos });
    return c;
  };

  var doNavegador = function () {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CHAVE_LOCAL)); } catch (e) { /* sem acesso: usa a semente */ }
    return { modo: 'demo', catalogo: normalizar(c) };
  };

  var comPrazo = function (promessa, ms) {
    return new Promise(function (ok, erro) {
      var t = setTimeout(function () { erro(new Error('prazo')); }, ms);
      promessa.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); erro(e); });
    });
  };

  var carregar = function () {
    var fim = function (r) { modo = r.modo; return r; };
    if (location.protocol === 'file:' || !window.fetch) return Promise.resolve(fim(doNavegador()));
    return comPrazo(fetch(API + '?acao=catalogo', { cache: 'no-store' }), 6000)
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (j) {
        semSenha = !!(j && j.modo !== 'real' && j.criarSenha);
        var r = !j || j.modo !== 'real' ? doNavegador() : { modo: 'real', catalogo: normalizar(j.catalogo) };
        mercado = null;
        localSalvo = null;
        agendaLigada = !!(j && j.agenda);
        if (j && j.mercado && j.mercado.vitrine && Array.isArray(j.mercado.vitrine.produtos)) {
          mercado = { gestao: !!j.mercado.gestao, pedidos: j.mercado.pedidos !== false };
          localSalvo = r.catalogo;
          r.catalogo = comMercado(j.mercado.vitrine, localSalvo);
        }
        return fim(r);
      })
      .catch(function () { return fim(doNavegador()); });
  };

  /* ---------- Servidor (só a gerência usa) ---------- */

  var token = function () { try { return sessionStorage.getItem(CHAVE_TOKEN) || ''; } catch (e) { return ''; } };
  var guardarToken = function (t) {
    try { if (t) sessionStorage.setItem(CHAVE_TOKEN, t); else sessionStorage.removeItem(CHAVE_TOKEN); } catch (e) { /* vale só nesta página */ }
  };

  var enviar = function (acao, corpo) {
    corpo = corpo || {};
    corpo.token = token();
    return fetch(API + '?acao=' + acao, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(corpo)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        var e = new Error(j.erro || 'O servidor não respondeu agora. Tente de novo em instantes.');
        e.codigo = j.codigo || 'interno';
        if (e.codigo === 'sessao') guardarToken('');
        throw e;
      });
    }, function () {
      throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
    });
  };

  var entrar = function (senha) {
    return enviar('entrar', { senha: senha }).then(function (j) { guardarToken(j.token); return true; });
  };

  // Primeiro acesso: grava a senha no servidor e já entra.
  var criarSenha = function (senha) {
    return enviar('criar', { senha: senha }).then(function (j) { guardarToken(j.token); semSenha = false; return true; });
  };

  // Troca a senha; as sessões abertas em outros aparelhos deixam de valer.
  var trocarSenha = function (atual, nova) {
    return enviar('trocar', { atual: atual, nova: nova }).then(function (j) { guardarToken(j.token); return true; });
  };

  var sessaoValida = function () {
    if (modo !== 'real') return Promise.resolve(true);
    if (!token()) return Promise.resolve(false);
    return enviar('sessao').then(function () { return true; }, function () { return false; });
  };

  // Grava o catálogo inteiro. Devolve o novo número de revisão.
  var salvar = function (catalogo) {
    // loja ligada ao marketplace: aqui só a agenda muda; pontos e produtos de antes ficam como estavam
    if (mercado && localSalvo) {
      var guardar = copia(localSalvo);
      guardar.agenda = catalogo.agenda;
      guardar.rev = catalogo.rev;
      catalogo = guardar;
    }
    if (modo === 'real') {
      return enviar('salvar', { catalogo: catalogo }).then(function (j) { return j.rev; });
    }
    return new Promise(function (ok, erro) {
      try {
        var novo = copia(catalogo);
        novo.rev = (Number(catalogo.rev) || 0) + 1;
        localStorage.setItem(CHAVE_LOCAL, JSON.stringify(novo));
        ok(novo.rev);
      } catch (e) {
        erro(new Error('O navegador ficou sem espaço para guardar o catálogo. Use fotos menores ou remova algumas.'));
      }
    });
  };

  // Foto já reduzida (data URL). No servidor vira arquivo; na demonstração fica no próprio catálogo.
  var enviarFoto = function (dataUrl) {
    if (modo !== 'real') return Promise.resolve(dataUrl);
    return enviar('foto', { imagem: dataUrl }).then(function (j) { return j.img; });
  };

  var restaurar = function () {
    try { localStorage.removeItem(CHAVE_LOCAL); } catch (e) { /* nada guardado */ }
    return copia(SEMENTE);
  };

  /* ---------- Fotos ---------- */

  var semFoto = {};
  // Produto sem foto: um quadro com a inicial, nas cores da marca.
  var quadro = function (p) {
    var letra = (String(p.nome).normalize('NFD').match(/[A-Za-z0-9]/) || ['C'])[0].toUpperCase();
    if (!semFoto[letra]) {
      semFoto[letra] = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4ecdf"/><stop offset="1" stop-color="#e1d2bb"/></linearGradient></defs>' +
        '<rect width="400" height="400" fill="url(#g)"/>' +
        '<circle cx="200" cy="200" r="96" fill="none" stroke="#b4935a" stroke-width="1.2"/>' +
        '<circle cx="200" cy="200" r="108" fill="none" stroke="#b4935a" stroke-opacity=".35"/>' +
        '<text x="200" y="237" text-anchor="middle" font-family="Didot,\'Bodoni MT\',\'Times New Roman\',serif" font-size="108" fill="#6b4a38">' + letra + '</text>' +
        '</svg>');
    }
    return semFoto[letra];
  };

  var temMiniatura = function (p) { return /^prod-[a-z0-9-]+\.webp$/.test(p.img || ''); };

  var foto = function (p, pequena) {
    var img = p.img || '';
    if (!img) return quadro(p);
    if (/^data:image\//.test(img) || /^https?:\/\//.test(img)) return img;
    if (pequena && temMiniatura(p)) return 'assets/img/' + img.replace(/\.webp$/, '-480.webp');
    return 'assets/img/' + img;
  };

  /* ---------- Procedimentos do Studio ---------- */

  // Caminho da foto de um procedimento, venha de agenda.json, do servidor ou do navegador.
  var fotoServico = function (img) {
    return /^loja\//.test(img || '') ? 'assets/img/' + img : img;
  };

  /* Junta agenda.json (base) com o que a gerente mudou (ag = catalogo.agenda).
     Cada procedimento sai com modo resolvido ('online' quando não há outro),
     editado: true se a gerente mexeu nele e novo: true se foi criado na gerência.
     Preço de exemplo (exemplo: true) deixa de ser exemplo quando a gerente salva o procedimento. */
  var studio = function (base, ag) {
    ag = ag || {};
    var ajustes = ag.servicos || {};
    var modos = ag.modos || {};
    var cats = {};
    (base.categorias || []).forEach(function (c) { cats[c.id] = true; });
    var vistos = {};
    var lista = (base.servicos || []).map(function (s0) {
      var s = copia(s0);
      vistos[s.id] = true;
      s.modoBase = s.modo || 'online';
      var a = ajustes[s.id];
      if (a) {
        for (var k in a) if (k !== 'cat') s[k] = a[k];
        s.editado = true;
        delete s.exemplo;
      }
      return s;
    });
    for (var id in ajustes) {
      var a = ajustes[id];
      if (vistos[id] || !cats[a.cat] || !a.nome) continue;
      var s = { id: id, trinksId: 0, cat: a.cat, nome: '', sub: '', minutos: 60, preco: 0, img: '', desc: '', novo: true, modoBase: 'online' };
      for (var k in a) s[k] = a[k];
      // entra logo depois do último procedimento da mesma categoria
      var depois = -1;
      lista.forEach(function (x, i) { if (x.cat === s.cat && x.modo !== 'oculto') depois = i; });
      if (depois < 0) lista.push(s); else lista.splice(depois + 1, 0, s);
    }
    lista.forEach(function (s) {
      s.modo = MODOS.indexOf(modos[s.id]) >= 0 ? modos[s.id] : s.modoBase;
      if (!s.img) s.img = (base.categorias.filter(function (c) { return c.id === s.cat; })[0] || {}).img || 'assets/img/proc-sobrancelhas.webp';
      s.img = fotoServico(s.img);
      s.preco = Number(s.preco) || 0;
      s.minutos = Math.max(10, Math.round(Number(s.minutos) || 60));
    });
    return lista;
  };

  window.CondessaCatalogo = {
    studio: studio,
    fotoServico: fotoServico,
    carregar: carregar,
    salvar: salvar,
    entrar: entrar,
    criarSenha: criarSenha,
    // marketplace: null quando a loja não está ligada; senão { gestao, pedidos }
    mercado: function () { return mercado; },
    daVitrine: daVitrine,
    // chamada de gestão (rotas liberadas em api/mercado.php)
    mkt: function (metodo, caminho, corpo) {
      return enviar('mercado', { metodo: metodo, caminho: caminho, corpo: corpo === undefined ? null : corpo }).then(function (j) { return j.dados; });
    },
    // agenda do Studio pelo concentrador: true quando o servidor tem a chave
    agendaLigada: function () { return agendaLigada; },
    // chamada à agenda (rotas liberadas em api/loja.php). Resolve { status, dados }.
    agenda: function (metodo, caminho, corpo) {
      return enviar('agenda', { metodo: metodo, caminho: caminho, corpo: corpo === undefined ? null : corpo });
    },
    mktProdutos: function () { return enviar('mercado-produtos'); },
    mktFotos: function (produto, imagens, substituir) {
      return enviar('mercado-fotos', { produto: produto, imagens: imagens, substituir: !!substituir }).then(function (j) { return j.dados; });
    },
    // pedido da cliente: grava no marketplace. Resolve { integrado, numero, pedido, total }.
    pedido: function (dados) { return comPrazo(enviar('pedido', dados), 45000); },
    trocarSenha: trocarSenha,
    semSenha: function () { return semSenha; },
    sair: function () { guardarToken(''); },
    sessaoValida: sessaoValida,
    enviarFoto: enviarFoto,
    restaurar: restaurar,
    // unidades que ainda podem entrar em um pedido (99 = sem controle de estoque)
    disponivel: function (p) { return typeof p.estoque === 'number' ? Math.min(p.estoque, 99) : 99; },
    foto: foto,
    temMiniatura: temMiniatura,
    slug: slug,
    novoId: novoId,
    modo: function () { return modo; }
  };
})();
