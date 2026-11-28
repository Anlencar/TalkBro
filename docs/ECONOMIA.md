# Economia do TalkBro — BroCoins, Loja, Imperador e Impulsos

## Como funciona
- **BroCoins** são moedas virtuais. Conta nova começa com **0**; moedas só entram por compra (ou venda de molduras).
- **Loja** (`/shop`): decorações de foto, efeitos de perfil e estilos de nome. Itens comprados ficam para sempre.
- **TalkBro Imperador**: assinatura paga com BroCoins (30, 90 ou 365 dias). Libera nomes coloridos,
  itens exclusivos, selo de coroa e **2 impulsos de servidor** inclusos. Não renova sozinha.
- **Impulsos**: 300 BroCoins por 30 dias (ou os 2 do Imperador). Níveis: 2 / 7 / 14 impulsos.
  Vantagens: mais emojis (30 → 60 → 120 → 250), áudio melhor nas salas (64 → 96 → 128 → 256 kbps),
  destaque no Descobrir e selo.

## Molduras de criadores
- Quem assina o Imperador de **3 meses ou 1 ano** pode criar molduras na aba **Loja → Criar**
  (imagem quadrada com o meio transparente, PNG/WebP/GIF até 1 MB, preço de 50 a 5.000).
- Toda moldura fica **em análise** até um administrador aprovar em `/admin`.
- Em cada venda: **70%** para o criador e **30%** para a conta administradora (comissão).
- Saque em dinheiro real dos ganhos ainda não existe: os ganhos ficam em BroCoins.

## Administração
- Administradores ficam na tabela `platform_admins` (sem escrita pelo app; só por SQL).
  A conta de `quisofarm67@gmail.com` foi registrada na migração 0012.
- Admin tem o Imperador permanente, itens oficiais de graça, impulsos de graça (permanentes),
  recebe as comissões e acessa `/admin` (números e fila de molduras).

## Segurança
- O saldo só muda por funções do banco (`wallet_apply`, `purchase_item`, `buy_premium`, `boost_server`).
  O cliente não tem permissão de escrita em `wallets`, `coin_transactions`, `coin_orders`, `user_items`
  nem nas colunas de itens/assinatura de `profiles`.
- Toda movimentação fica no extrato (`coin_transactions`), com referência única (idempotente).
- Compra com dinheiro: o servidor cria o pedido (`coin_orders`) e o checkout do Mercado Pago.
  Quando o pagamento muda, o webhook `/api/webhooks/mercadopago` **busca o pagamento na API do
  Mercado Pago** com o token da conta e só credita se estiver `approved`, em BRL e com o valor certo.
  Estorno/chargeback retira as moedas (até o saldo disponível).

## Ativar os pagamentos (uma vez)
1. Crie/entre na sua conta do Mercado Pago e vá em **Suas integrações → Criar aplicação**
   (tipo: pagamentos online, Checkout Pro).
2. Em **Credenciais de produção**, copie o **Access Token**.
3. Na Vercel: **Settings → Environment Variables** → `MERCADOPAGO_ACCESS_TOKEN` = (o token). Faça um redeploy.
4. (Opcional) Em **Webhooks**, cadastre `https://SEU-DOMINIO/api/webhooks/mercadopago` com o evento
   *Pagamentos* e coloque a assinatura secreta em `MERCADOPAGO_WEBHOOK_SECRET`.
   O checkout já envia a URL de notificação automaticamente, então este passo é só reforço.

Nunca envie o token por chat/e-mail nem coloque no código. O dinheiro cai direto na sua conta do Mercado Pago.
