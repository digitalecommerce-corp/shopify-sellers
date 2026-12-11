import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  processarCancelamentoPedido,
  processarPedidoParaComissao,
  type PedidoCanceladoWebhookPayload,
  type PedidoShopifyWebhookPayload,
} from "../models/pedido.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, topic, shop } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  let resultado = await processarCancelamentoPedido(
    payload as PedidoCanceladoWebhookPayload,
  );

  // Hospedagem gratuita hiberna: o orders/create pode ainda estar em
  // retentativa quando o cancelamento chega. O payload de orders/cancelled é
  // o Order completo (note_attributes, subtotal, created_at), então
  // registramos a venda primeiro (idempotente pelo shopifyOrderId) e
  // aplicamos o cancelamento em seguida, sem perder o evento.
  if (resultado.status === "ignorado_pedido_nao_encontrado") {
    await processarPedidoParaComissao(payload as PedidoShopifyWebhookPayload);
    resultado = await processarCancelamentoPedido(
      payload as PedidoCanceladoWebhookPayload,
    );
  }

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
