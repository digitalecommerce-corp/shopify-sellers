import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  calcularResumoVendas,
  calcularValoresValidos,
  listarVendas,
} from "../models/pedido.server";
import { contarVendedorasAtivas } from "../models/vendedora.server";
import {
  formatarDataBR,
  formatarMoedaBRL,
  formatarStatusFinanceiro,
  tomStatusFinanceiro,
} from "../utils/formatacao";

const LIMITE_VENDAS_RECENTES = 5;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const [resumoMes, lista, vendedorasAtivas] = await Promise.all([
    calcularResumoVendas({ periodo: "mes" }),
    listarVendas({ periodo: "todos" }, 1),
    contarVendedorasAtivas(),
  ]);

  return {
    resumoMes: {
      totalVendido: formatarMoedaBRL(resumoMes.totalVendido),
      totalComissao: formatarMoedaBRL(resumoMes.totalComissao),
      quantidadeVendas: resumoMes.quantidadeVendas,
    },
    vendedorasAtivas,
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
        vendedoraNome: venda.vendedora?.nome ?? null,
        statusFinanceiro: venda.statusFinanceiro,
        statusLabel: formatarStatusFinanceiro(venda.statusFinanceiro),
        statusTom: tomStatusFinanceiro(venda.statusFinanceiro),
      };
    }),
  };
};

export default function Home() {
  const { resumoMes, vendedorasAtivas, vendasRecentes } =
    useLoaderData<typeof loader>();

  return (
    <s-page heading="Visão geral">
      <s-section>
        <s-paragraph color="subdued">
          Acompanhe o desempenho das vendas atribuídas às suas vendedoras.
        </s-paragraph>
      </s-section>

      <s-section>
        <s-grid
          gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))"
          gap="base"
        >
          <CardResumo
            label="Vendas atribuídas no mês"
            valor={resumoMes.totalVendido}
          />
          <CardResumo
            label="Comissões geradas no mês"
            valor={resumoMes.totalComissao}
          />
          <CardResumo
            label="Pedidos atribuídos no mês"
            valor={String(resumoMes.quantidadeVendas)}
          />
          <CardResumo
            label="Vendedoras ativas"
            valor={String(vendedorasAtivas)}
          />
        </s-grid>
      </s-section>

      <s-section>
        <s-stack direction="inline" gap="base">
          <s-button href="/app/vendedoras" variant="secondary">
            Gerenciar vendedoras
          </s-button>
          <s-button href="/app/vendas" variant="secondary">
            Ver todas as vendas
          </s-button>
        </s-stack>
      </s-section>

      <s-section heading="Vendas recentes">
        {vendasRecentes.length === 0 ? (
          <s-paragraph>
            Nenhuma venda atribuída ainda. Assim que um pedido com indicação
            de vendedora for criado, ele aparece aqui.
          </s-paragraph>
        ) : (
          <>
            <s-table variant="auto">
              <s-table-header-row>
                <s-table-header listSlot="primary">Pedido</s-table-header>
                <s-table-header listSlot="secondary">Vendedora</s-table-header>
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
                    <s-table-cell>{venda.vendedoraNome ?? "—"}</s-table-cell>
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
            <s-link href="/app/vendas">Ver todas as vendas</s-link>
          </>
        )}
      </s-section>
    </s-page>
  );
}

function CardResumo({ label, valor }: { label: string; valor: string }) {
  return (
    <s-box
      padding="base"
      borderWidth="base"
      borderRadius="base"
      background="subdued"
    >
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
