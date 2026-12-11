import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  processarCancelamentoPedido,
  type PedidoCanceladoWebhookPayload,
} from "../models/pedido.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, topic, shop } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  const resultado = await processarCancelamentoPedido(
    payload as PedidoCanceladoWebhookPayload,
  );

  switch (resultado.status) {
    case "ignorado_pedido_nao_encontrado":
      console.log(
        "[Seller Ref][cancelamento] pedido sem venda atribuída — ignorado.",
      );
      break;
    case "ja_cancelado":
      console.log(
        `[Seller Ref][cancelamento] pedido ${resultado.shopifyOrderId} já estava cancelado — ignorado (idempotência).`,
      );
      break;
    case "cancelado":
      console.log(
        `[Seller Ref][cancelamento] pedido ${resultado.shopifyOrderId} cancelado — venda/comissão zeradas.`,
      );
      break;
  }

  return new Response();
};
