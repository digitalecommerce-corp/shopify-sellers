import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  TIPOS_ORIGEM_RELATORIO,
  TIPOS_PERIODO_RELATORIO,
  gerarRelatorioCSV,
  type OrigemRelatorio,
  type TipoPeriodoRelatorio,
} from "../models/relatorio.server";
import { buscarVendedora } from "../models/vendedora.server";

// Meio-dia UTC evita ambiguidade de fuso: horário de Brasília (UTC-3) nunca
// cruza para o dia anterior/seguinte a partir de meio-dia UTC, então a data
// escolhida pelo usuário sempre corresponde ao dia civil em São Paulo,
// independente da matemática de offset aplicada depois pelos helpers de
// início/fim de período.
function interpretarDataReferencia(dataISO: string) {
  return new Date(`${dataISO}T12:00:00Z`);
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const url = new URL(request.url);

  const tipoPeriodoParam = url.searchParams.get("tipoPeriodo");
  const tipoPeriodo: TipoPeriodoRelatorio = TIPOS_PERIODO_RELATORIO.includes(
    tipoPeriodoParam as TipoPeriodoRelatorio,
  )
    ? (tipoPeriodoParam as TipoPeriodoRelatorio)
    : "dia";

  const dataParam = url.searchParams.get("data") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataParam)) {
    throw new Response("Data de referência inválida.", { status: 400 });
  }
  const dataReferencia = interpretarDataReferencia(dataParam);

  const origemTipoParam = url.searchParams.get("origem");
  const origemTipo = TIPOS_ORIGEM_RELATORIO.includes(
    origemTipoParam as OrigemRelatorio["tipo"],
  )
    ? (origemTipoParam as OrigemRelatorio["tipo"])
    : "geral";

  let origem: OrigemRelatorio;

  if (origemTipo === "vendedora") {
    const vendedoraId = url.searchParams.get("vendedoraId");
    const vendedora = vendedoraId ? await buscarVendedora(vendedoraId) : null;

    if (!vendedora) {
      throw new Response("Vendedora não encontrada.", { status: 400 });
    }

    origem = {
      tipo: "vendedora",
      vendedoraId: vendedora.id,
      vendedoraCodigo: vendedora.codigo,
    };
  } else if (origemTipo === "vendedoras") {
    origem = { tipo: "vendedoras" };
  } else if (origemTipo === "site") {
    origem = { tipo: "site" };
  } else {
    origem = { tipo: "geral" };
  }

  const { conteudo, nomeArquivo } = await gerarRelatorioCSV(
    origem,
    tipoPeriodo,
    dataReferencia,
  );

  return new Response(conteudo, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
    },
  });
};
