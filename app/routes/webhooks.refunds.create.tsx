import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  processarReembolsoPedido,
  type ReembolsoShopifyWebhookPayload,
} from "../models/pedido.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, topic, shop } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  const payloadTipado = payload as ReembolsoShopifyWebhookPayload;

  const resultado = await processarReembolsoPedido(payloadTipado);

  switch (resultado.status) {
    case "ignorado_pedido_nao_encontrado":
      console.log(
        "[Seller Ref][reembolso] pedido sem venda atribuída — ignorado.",
      );
      break;
    case "ja_processado":
      console.log(
        `[Seller Ref][reembolso] refund ${resultado.shopifyRefundId} já processado anteriormente — ignorado (idempotência).`,
      );
      break;
    case "processado":
      console.log(
        `[Seller Ref][reembolso] pedido ${resultado.shopifyOrderId} — reembolso de produtos aplicado: R$ ${resultado.valorBaseAplicado} (frete não incluído).`,
      );
      break;
  }

  return new Response();
};
