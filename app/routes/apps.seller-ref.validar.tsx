import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { buscarVendedoraPorCodigo } from "../models/vendedora.server";

// Rota exposta via Shopify App Proxy (/apps/seller-ref/validar no storefront).
// authenticate.public.appProxy verifica a assinatura da Shopify antes de
// deixar a requisição prosseguir, então não há acesso direto/público ao
// backend nem ao Prisma a partir do navegador.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const codigo = url.searchParams.get("codigo")?.trim() ?? "";

  try {
    await authenticate.public.appProxy(request);
  } catch (error) {
    console.error(
      "[Seller Ref][proxy] falha ao validar assinatura do App Proxy:",
      error,
    );
    throw error;
  }

  if (!codigo) {
    return Response.json({ valido: false });
  }

  const vendedora = await buscarVendedoraPorCodigo(codigo);

  if (!vendedora || !vendedora.ativa) {
    return Response.json({ valido: false });
  }

  return Response.json({ valido: true, codigo: vendedora.codigo });
};
