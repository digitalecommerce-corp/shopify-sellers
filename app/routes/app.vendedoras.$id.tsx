import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { buscarVendedora } from "../models/vendedora.server";
import {
  calcularResumoVendas,
  calcularValoresValidos,
  listarVendas,
} from "../models/pedido.server";
import {
  formatarDataBR,
  formatarMoedaBRL,
  formatarStatusFinanceiro,
  tomStatusFinanceiro,
} from "../utils/formatacao";

const LIMITE_VENDAS_RECENTES = 5;

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const id = params.id;

  if (!id) {
    throw new Response("Vendedora não encontrada.", { status: 404 });
  }

  const vendedora = await buscarVendedora(id);

  if (!vendedora) {
    throw new Response("Vendedora não encontrada.", { status: 404 });
  }

  const filtro = { vendedoraId: id, periodo: "todos" as const };

  const [resumo, lista] = await Promise.all([
    calcularResumoVendas(filtro),
    listarVendas(filtro, 1),
  ]);

  return {
    vendedora: {
      id: vendedora.id,
      nome: vendedora.nome,
      codigo: vendedora.codigo,
      comissaoPercentual: vendedora.comissaoPercentual.toString(),
      ativa: vendedora.ativa,
    },
    resumo: {
      totalVendido: formatarMoedaBRL(resumo.totalVendido),
      totalComissao: formatarMoedaBRL(resumo.totalComissao),
      quantidadeVendas: resumo.quantidadeVendas,
      ticketMedio: formatarMoedaBRL(resumo.ticketMedio),
    },
    vendasRecentes: lista.vendas.slice(0, LIMITE_VENDAS_RECENTES).map((venda) => {
      const { valorBaseValido, valorComissaoValido } =
        calcularValoresValidos(venda);

      return {
        id: venda.id,
        numeroPedido: venda.numeroPedido,
        data: formatarDataBR(venda.criadoEmShopify),
        valorBaseComissao: formatarMoedaBRL(valorBaseValido),
        comissaoPercentualSnapshot: venda.comissaoPercentualSnapshot?.toString() ?? null,
        valorComissao: formatarMoedaBRL(valorComissaoValido),
        statusFinanceiro: venda.statusFinanceiro,
        statusLabel: formatarStatusFinanceiro(venda.statusFinanceiro),
        statusTom: tomStatusFinanceiro(venda.statusFinanceiro),
      };
    }),
  };
};

export default function VendedoraDetalhe() {
  const { vendedora, resumo, vendasRecentes } = useLoaderData<typeof loader>();

  return (
    <s-page heading={vendedora.nome}>
      <s-link slot="breadcrumb-actions" href="/app/vendedoras">
        Vendedoras
      </s-link>

      <s-section heading="Cadastro">
        <s-stack direction="inline" gap="large">
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Código</s-text>
            <s-text>{vendedora.codigo}</s-text>
          </s-stack>
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Comissão atual</s-text>
            <s-text>{vendedora.comissaoPercentual}%</s-text>
          </s-stack>
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Status</s-text>
            <s-badge tone={vendedora.ativa ? "success" : "neutral"}>
              {vendedora.ativa ? "Ativa" : "Inativa"}
            </s-badge>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section heading="Desempenho">
        <s-grid
          gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))"
          gap="base"
        >
          <CardResumo label="Total vendido" valor={resumo.totalVendido} />
          <CardResumo label="Total de comissões" valor={resumo.totalComissao} />
          <CardResumo
            label="Quantidade de vendas"
            valor={String(resumo.quantidadeVendas)}
          />
          <CardResumo label="Ticket médio" valor={resumo.ticketMedio} />
        </s-grid>
      </s-section>

      <s-section heading="Vendas recentes">
        {vendasRecentes.length === 0 ? (
          <s-paragraph>
            Nenhuma venda atribuída a esta vendedora ainda.
          </s-paragraph>
        ) : (
          <>
            <s-table variant="auto">
              <s-table-header-row>
                <s-table-header listSlot="primary">Pedido</s-table-header>
                <s-table-header>Data</s-table-header>
                <s-table-header format="currency">Valor da venda</s-table-header>
                <s-table-header format="numeric">Comissão %</s-table-header>
                <s-table-header format="currency">
                  Valor da comissão
                </s-table-header>
                <s-table-header>Status</s-table-header>
              </s-table-header-row>
              <s-table-body>
                {vendasRecentes.map((venda) => (
                  <s-table-row key={venda.id}>
                    <s-table-cell>{venda.numeroPedido ?? "—"}</s-table-cell>
                    <s-table-cell>{venda.data}</s-table-cell>
                    <s-table-cell>{venda.valorBaseComissao}</s-table-cell>
                    <s-table-cell>
                      {venda.comissaoPercentualSnapshot
                        ? `${venda.comissaoPercentualSnapshot}%`
                        : "—"}
                    </s-table-cell>
                    <s-table-cell>{venda.valorComissao}</s-table-cell>
                    <s-table-cell>
                      <s-badge tone={venda.statusTom}>{venda.statusLabel}</s-badge>
                    </s-table-cell>
                  </s-table-row>
                ))}
              </s-table-body>
            </s-table>
            <s-link href={`/app/vendas?vendedoraId=${vendedora.id}`}>
              Ver todas as vendas desta vendedora
            </s-link>
          </>
        )}
      </s-section>
    </s-page>
  );
}

function CardResumo({ label, valor }: { label: string; valor: string }) {
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
      <s-stack direction="block" gap="small">
        <s-text color="subdued">{label}</s-text>
        <s-heading>{valor}</s-heading>
      </s-stack>
    </s-box>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
