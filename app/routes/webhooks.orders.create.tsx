import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  processarPedidoParaComissao,
  type PedidoShopifyWebhookPayload,
} from "../models/pedido.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, topic, shop } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  const resultado = await processarPedidoParaComissao(
    payload as PedidoShopifyWebhookPayload,
  );

  switch (resultado.status) {
    case "ja_processado":
      console.log(
        `[Seller Ref][pedido] pedido ${resultado.shopifyOrderId} já processado anteriormente — ignorado (idempotência).`,
      );
      break;
    case "registrado":
      console.log(
        `[Seller Ref][pedido] venda registrada para vendedora ${resultado.vendedoraId} — pedido ${resultado.shopifyOrderId}.`,
      );
      break;
    case "registrado_site":
      console.log(
        `[Seller Ref][pedido] venda registrada como Site (sem comissão) — pedido ${resultado.shopifyOrderId}${
          resultado.codigoRefTentado
            ? ` (código tentado: "${resultado.codigoRefTentado}")`
            : ""
        }.`,
      );
      break;
  }

  return new Response();
};
