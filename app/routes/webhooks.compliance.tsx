import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

// Webhooks obrigatórios de privacidade (customers/data_request,
// customers/redact, shop/redact). authenticate.webhook valida o HMAC e
// responde 401 quando a assinatura é inválida.
//
// O app não armazena dados pessoais de clientes (só ID/número do pedido,
// valores e o código da vendedora), então customers/* não tem o que
// exportar nem apagar. shop/redact chega 48h após a desinstalação: removemos
// as sessões da loja. Vendas e vendedoras ficam no banco exclusivo do
// cliente e são apagadas junto com a instância, por decisão operacional.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  if (topic === "SHOP_REDACT") {
    await db.session.deleteMany({ where: { shop } });
  }

  return new Response();
};
