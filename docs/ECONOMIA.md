# Economia do TalkBro — BroCoins, Loja, Imperador e Impulsos

## Como funciona
- **BroCoins** são moedas virtuais (sem valor de saque). Todo usuário ganha **150** de boas-vindas.
- **Loja** (`/shop`): decorações de foto, efeitos de perfil e estilos de nome. Itens comprados ficam para sempre.
- **TalkBro Imperador**: assinatura paga com BroCoins (30, 90 ou 365 dias). Libera nomes coloridos,
  itens exclusivos, selo de coroa e **2 impulsos de servidor** inclusos. Não renova sozinha.
- **Impulsos**: 300 BroCoins por 30 dias (ou os 2 do Imperador). Níveis: 2 / 7 / 14 impulsos.
  Vantagens: mais emojis (30 → 60 → 120 → 250), áudio melhor nas salas (64 → 96 → 128 → 256 kbps),
  destaque no Descobrir e selo.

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
