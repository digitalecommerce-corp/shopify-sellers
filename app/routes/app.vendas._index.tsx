import { useState } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSearchParams } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  calcularResumoVendas,
  calcularValoresValidos,
  listarVendas,
} from "../models/pedido.server";
import { PERIODOS_VALIDOS, type PeriodoFiltro } from "../models/periodo";
import { listarVendedoras } from "../models/vendedora.server";
import {
  formatarDataBR,
  formatarMoedaBRL,
  formatarStatusFinanceiro,
  tomStatusFinanceiro,
} from "../utils/formatacao";

const LABELS_PERIODO: Record<PeriodoFiltro, string> = {
  hoje: "Hoje",
  "7dias": "Últimos 7 dias",
  "30dias": "Últimos 30 dias",
  mes: "Este mês",
  todos: "Todos",
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const url = new URL(request.url);
  const vendedoraIdParam = url.searchParams.get("vendedoraId") || undefined;
  const periodoParam = url.searchParams.get("periodo");
  const periodo: PeriodoFiltro = PERIODOS_VALIDOS.includes(
    periodoParam as PeriodoFiltro,
  )
    ? (periodoParam as PeriodoFiltro)
    : "todos";
  const pagina = Number(url.searchParams.get("pagina")) || 1;

  const vendedoras = await listarVendedoras();

  // Só aplica o filtro por vendedora se o id da URL corresponder a uma
  // vendedora que realmente existe — evita zerar os resultados
  // silenciosamente quando a URL carrega um id inválido/desatualizado
  // (mesma proteção que "periodo" já tinha contra valores inesperados).
  const vendedoraId = vendedoras.some((v) => v.id === vendedoraIdParam)
    ? vendedoraIdParam
    : undefined;

  const filtro = { vendedoraId, periodo };

  const [resumo, lista] = await Promise.all([
    calcularResumoVendas(filtro),
    listarVendas(filtro, pagina),
  ]);

  return {
    filtro: { vendedoraId: vendedoraId ?? "", periodo },
    resumo: {
      totalVendido: formatarMoedaBRL(resumo.totalVendido),
      totalComissao: formatarMoedaBRL(resumo.totalComissao),
      quantidadeVendas: resumo.quantidadeVendas,
      ticketMedio: formatarMoedaBRL(resumo.ticketMedio),
    },
    vendas: lista.vendas.map((venda) => {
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
    paginaAtual: lista.paginaAtual,
    totalPaginas: lista.totalPaginas,
    vendedoras: vendedoras.map((vendedora) => ({
      id: vendedora.id,
      nome: vendedora.nome,
      ativa: vendedora.ativa,
    })),
  };
};

export default function Vendas() {
  const {
    filtro,
    resumo,
    vendas,
    paginaAtual,
    totalPaginas,
    vendedoras,
  } = useLoaderData<typeof loader>();
  const [, setSearchParams] = useSearchParams();

  const atualizarFiltro = (chave: string, valor: string) => {
    setSearchParams((atual) => {
      const proximo = new URLSearchParams(atual);

      if (valor) {
        proximo.set(chave, valor);
      } else {
        proximo.delete(chave);
      }

      proximo.delete("pagina");
      return proximo;
    });
  };

  const irParaPagina = (pagina: number) => {
    setSearchParams((atual) => {
      const proximo = new URLSearchParams(atual);
      proximo.set("pagina", String(pagina));
      return proximo;
    });
  };

  return (
    <s-page heading="Vendas">
      <ExportarRelatorioModal vendedoras={vendedoras} />

      <s-section>
        <s-grid
          gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))"
          gap="base"
        >
          <CardResumo label="Vendas atribuídas (R$)" valor={resumo.totalVendido} />
          <CardResumo label="Total de comissões" valor={resumo.totalComissao} />
          <CardResumo
            label="Pedidos atribuídos"
            valor={String(resumo.quantidadeVendas)}
          />
          <CardResumo label="Ticket médio" valor={resumo.ticketMedio} />
        </s-grid>
      </s-section>

      <s-section heading="Filtros">
        <s-stack direction="inline" gap="base">
          <s-select
            label="Vendedora"
            value={filtro.vendedoraId}
            onChange={(event) =>
              atualizarFiltro("vendedoraId", event.currentTarget.value)
            }
          >
            <s-option value="">Todas as vendedoras</s-option>
            {vendedoras.map((vendedora) => (
              <s-option key={vendedora.id} value={vendedora.id}>
                {vendedora.nome}
                {vendedora.ativa ? "" : " (inativa)"}
              </s-option>
            ))}
          </s-select>

          <s-select
            label="Período"
            value={filtro.periodo}
            onChange={(event) =>
              atualizarFiltro("periodo", event.currentTarget.value)
            }
          >
            {PERIODOS_VALIDOS.map((periodo) => (
              <s-option key={periodo} value={periodo}>
                {LABELS_PERIODO[periodo]}
              </s-option>
            ))}
          </s-select>
        </s-stack>
      </s-section>

      <s-section heading="Pedidos">
        {vendas.length === 0 ? (
          <s-paragraph>
            Nenhuma venda atribuída encontrada para os filtros selecionados.
          </s-paragraph>
        ) : (
          <s-table
            variant="auto"
            paginate={totalPaginas > 1}
            hasPreviousPage={paginaAtual > 1}
            hasNextPage={paginaAtual < totalPaginas}
            onPreviousPage={() => irParaPagina(paginaAtual - 1)}
            onNextPage={() => irParaPagina(paginaAtual + 1)}
          >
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
              {vendas.map((venda) => (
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
        )}
      </s-section>
    </s-page>
  );
}

const LABELS_TIPO_PERIODO_RELATORIO: Record<string, string> = {
  dia: "Diário",
  semana: "Semanal",
  mes: "Mensal",
};

const LABELS_ORIGEM_RELATORIO: Record<string, string> = {
  geral: "Geral (vendedoras + site)",
  vendedoras: "Todas as vendedoras",
  vendedora: "Vendedora específica",
  site: "Site / Sem indicação",
};

function ExportarRelatorioModal({
  vendedoras,
}: {
  vendedoras: { id: string; nome: string; ativa: boolean }[];
}) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [tipoPeriodo, setTipoPeriodo] = useState("dia");
  const [data, setData] = useState(hoje);
  const [origem, setOrigem] = useState("geral");
  const [vendedoraId, setVendedoraId] = useState(vendedoras[0]?.id ?? "");
  const [isBaixando, setIsBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const labelData =
    tipoPeriodo === "dia"
      ? "Data"
      : tipoPeriodo === "semana"
        ? "Qualquer data da semana desejada (segunda a domingo)"
        : "Qualquer data do mês desejado";

  const gerarUrl = () => {
    const params = new URLSearchParams({ tipoPeriodo, data, origem });

    if (origem === "vendedora" && vendedoraId) {
      params.set("vendedoraId", vendedoraId);
    }

    return `/app/vendas/exportar?${params.toString()}`;
  };

  // Busca o CSV via fetch autenticado (mesma sessão do iframe embedded, ao
  // contrário de abrir a URL numa aba nova ou navegar o iframe até ela) e
  // aciona o download localmente a partir de um Blob, sem sair de
  // /app/vendas. isBaixando impede clique duplo/requisição duplicada.
  const baixarRelatorio = async () => {
    if (isBaixando) {
      return;
    }

    setIsBaixando(true);
    setErro(null);

    try {
      const resposta = await fetch(gerarUrl(), { credentials: "same-origin" });

      if (!resposta.ok) {
        throw new Error(
          "Não foi possível gerar o relatório. Tente novamente.",
        );
      }

      const disposicao = resposta.headers.get("Content-Disposition") ?? "";
      const nomeCorrespondente = disposicao.match(/filename="?([^"]+)"?/);
      const nomeArquivo = nomeCorrespondente?.[1] ?? "relatorio.csv";

      const blob = await resposta.blob();
      const blobUrl = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = nomeArquivo;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (erroCapturado) {
      setErro(
        erroCapturado instanceof Error
          ? erroCapturado.message
          : "Erro inesperado ao baixar o relatório.",
      );
    } finally {
      setIsBaixando(false);
    }
  };

  return (
    <>
      <s-button
        slot="primary-action"
        command="--show"
        commandFor="modal-exportar-relatorio"
      >
        Exportar relatório
      </s-button>

      <s-modal id="modal-exportar-relatorio" heading="Exportar relatório">
        <s-stack direction="block" gap="base">
          {erro && (
            <s-banner tone="critical" heading="Não foi possível exportar">
              <s-paragraph>{erro}</s-paragraph>
            </s-banner>
          )}

          <s-select
            label="Período"
            value={tipoPeriodo}
            onChange={(event) => setTipoPeriodo(event.currentTarget.value)}
          >
            {Object.entries(LABELS_TIPO_PERIODO_RELATORIO).map(
              ([valor, texto]) => (
                <s-option key={valor} value={valor}>
                  {texto}
                </s-option>
              ),
            )}
          </s-select>

          <s-date-field
            label={labelData}
            value={data}
            onChange={(event) => setData(event.currentTarget.value)}
          />

          <s-select
            label="Origem das vendas"
            value={origem}
            onChange={(event) => setOrigem(event.currentTarget.value)}
          >
            {Object.entries(LABELS_ORIGEM_RELATORIO).map(
              ([valor, texto]) => (
                <s-option key={valor} value={valor}>
                  {texto}
                </s-option>
              ),
            )}
          </s-select>

          {origem === "vendedora" && (
            <s-select
              label="Vendedora"
              value={vendedoraId}
              onChange={(event) => setVendedoraId(event.currentTarget.value)}
            >
              {vendedoras.map((vendedora) => (
                <s-option key={vendedora.id} value={vendedora.id}>
                  {vendedora.nome}
                  {vendedora.ativa ? "" : " (inativa)"}
                </s-option>
              ))}
            </s-select>
          )}
        </s-stack>

        <s-button
          slot="primary-action"
          variant="primary"
          disabled={isBaixando || (origem === "vendedora" && !vendedoraId)}
          {...(isBaixando ? { loading: true } : {})}
          onClick={baixarRelatorio}
        >
          Baixar CSV
        </s-button>
        <s-button
          slot="secondary-actions"
          command="--hide"
          commandFor="modal-exportar-relatorio"
        >
          Cancelar
        </s-button>
      </s-modal>
    </>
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
