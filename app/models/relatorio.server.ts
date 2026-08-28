import { Prisma } from "@prisma/client";
import db from "../db.server";
import {
  OFFSET_SAO_PAULO_MS,
  calcularValoresValidos,
  inicioDoDiaEmSaoPaulo,
  inicioDoMesEmSaoPaulo,
} from "./pedido.server";
import { formatarDataBR, formatarStatusFinanceiro } from "../utils/formatacao";

export type TipoPeriodoRelatorio = "dia" | "semana" | "mes";

export const TIPOS_PERIODO_RELATORIO: TipoPeriodoRelatorio[] = [
  "dia",
  "semana",
  "mes",
];

export type OrigemRelatorio =
  | { tipo: "geral" }
  | { tipo: "vendedoras" }
  | { tipo: "vendedora"; vendedoraId: string; vendedoraCodigo: string }
  | { tipo: "site" };

export type TipoOrigemRelatorio = OrigemRelatorio["tipo"];

export const TIPOS_ORIGEM_RELATORIO: TipoOrigemRelatorio[] = [
  "geral",
  "vendedoras",
  "vendedora",
  "site",
];

// --- Cálculo de intervalo (Diário/Semanal/Mensal), mesmo fuso America/Sao_Paulo
// já usado nos filtros de /app/vendas — reaproveita os helpers de início de
// dia/mês exportados de pedido.server.ts, só adiciona "fim" (necessário
// aqui porque o relatório pode ser de uma data passada, não só "agora") e
// a semana (segunda a domingo), que não existiam ainda.

function fimDoDiaEmSaoPaulo(referencia: Date) {
  const inicioProximoDia = inicioDoDiaEmSaoPaulo(
    new Date(referencia.getTime() + 24 * 60 * 60 * 1000),
  );
  return new Date(inicioProximoDia.getTime() - 1);
}

function fimDoMesEmSaoPaulo(referencia: Date) {
  const localMs = referencia.getTime() + OFFSET_SAO_PAULO_MS;
  const localDate = new Date(localMs);
  localDate.setUTCMonth(localDate.getUTCMonth() + 1, 1);
  localDate.setUTCHours(0, 0, 0, 0);
  const inicioProximoMes = new Date(localDate.getTime() - OFFSET_SAO_PAULO_MS);
  return new Date(inicioProximoMes.getTime() - 1);
}

function inicioDaSemanaEmSaoPaulo(referencia: Date) {
  const localMs = referencia.getTime() + OFFSET_SAO_PAULO_MS;
  const localDate = new Date(localMs);
  const diaDaSemana = localDate.getUTCDay(); // 0=domingo .. 6=sábado
  const deslocamentoParaSegunda = diaDaSemana === 0 ? 6 : diaDaSemana - 1;
  localDate.setUTCDate(localDate.getUTCDate() - deslocamentoParaSegunda);
  localDate.setUTCHours(0, 0, 0, 0);
  return new Date(localDate.getTime() - OFFSET_SAO_PAULO_MS);
}

function fimDaSemanaEmSaoPaulo(referencia: Date) {
  const inicio = inicioDaSemanaEmSaoPaulo(referencia);
  const inicioProximaSemana = new Date(
    inicio.getTime() + 7 * 24 * 60 * 60 * 1000,
  );
  return new Date(inicioProximaSemana.getTime() - 1);
}

export function calcularIntervaloRelatorio(
  tipoPeriodo: TipoPeriodoRelatorio,
  dataReferencia: Date,
): { inicio: Date; fim: Date } {
  if (tipoPeriodo === "dia") {
    return {
      inicio: inicioDoDiaEmSaoPaulo(dataReferencia),
      fim: fimDoDiaEmSaoPaulo(dataReferencia),
    };
  }

  if (tipoPeriodo === "semana") {
    return {
      inicio: inicioDaSemanaEmSaoPaulo(dataReferencia),
      fim: fimDaSemanaEmSaoPaulo(dataReferencia),
    };
  }

  return {
    inicio: inicioDoMesEmSaoPaulo(dataReferencia),
    fim: fimDoMesEmSaoPaulo(dataReferencia),
  };
}

function formatarDataISOSaoPaulo(data: Date) {
  const localMs = data.getTime() + OFFSET_SAO_PAULO_MS;
  const localDate = new Date(localMs);
  const ano = localDate.getUTCFullYear();
  const mes = String(localDate.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(localDate.getUTCDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

// --- Resumo agregado (usado tanto para o resumo geral do CSV quanto para
// a quebra "vendedoras vs site" no relatório Geral). Uma única consulta
// agrupada por status — sempre a partir dos campos já gravados no Pedido,
// nunca recalculando com a comissão atual da vendedora.

export type ResumoRelatorio = {
  totalVendidoOriginal: Prisma.Decimal;
  totalReembolsado: Prisma.Decimal;
  totalVendidoValido: Prisma.Decimal;
  totalComissaoOriginal: Prisma.Decimal;
  totalComissaoEstornada: Prisma.Decimal;
  totalComissaoValida: Prisma.Decimal;
  quantidadeTotal: number;
  quantidadeValida: number;
  quantidadeParcial: number;
  quantidadeTotalReembolsada: number;
  quantidadeCancelada: number;
};

export async function calcularResumoRelatorio(
  where: Prisma.PedidoWhereInput,
): Promise<ResumoRelatorio> {
  const porStatus = await db.pedido.groupBy({
    by: ["statusFinanceiro"],
    where,
    _count: true,
    _sum: {
      valorBaseComissao: true,
      valorBaseReembolsada: true,
      valorComissao: true,
      valorComissaoReembolsada: true,
    },
  });

  let totalVendidoOriginal = new Prisma.Decimal(0);
  let totalReembolsado = new Prisma.Decimal(0);
  let totalComissaoOriginal = new Prisma.Decimal(0);
  let totalComissaoEstornada = new Prisma.Decimal(0);
  let quantidadeTotal = 0;
  let quantidadeParcial = 0;
  let quantidadeTotalReembolsada = 0;
  let quantidadeCancelada = 0;

  for (const grupo of porStatus) {
    quantidadeTotal += grupo._count;
    totalVendidoOriginal = totalVendidoOriginal.plus(
      grupo._sum.valorBaseComissao ?? 0,
    );
    totalReembolsado = totalReembolsado.plus(
      grupo._sum.valorBaseReembolsada ?? 0,
    );
    totalComissaoOriginal = totalComissaoOriginal.plus(
      grupo._sum.valorComissao ?? 0,
    );
    totalComissaoEstornada = totalComissaoEstornada.plus(
      grupo._sum.valorComissaoReembolsada ?? 0,
    );

    if (grupo.statusFinanceiro === "reembolso_parcial") {
      quantidadeParcial = grupo._count;
    } else if (grupo.statusFinanceiro === "reembolso_total") {
      quantidadeTotalReembolsada = grupo._count;
    } else if (grupo.statusFinanceiro === "cancelado") {
      quantidadeCancelada = grupo._count;
    }
  }

  return {
    totalVendidoOriginal,
    totalReembolsado,
    totalVendidoValido: Prisma.Decimal.max(
      0,
      totalVendidoOriginal.minus(totalReembolsado),
    ),
    totalComissaoOriginal,
    totalComissaoEstornada,
    totalComissaoValida: Prisma.Decimal.max(
      0,
      totalComissaoOriginal.minus(totalComissaoEstornada),
    ),
    quantidadeTotal,
    quantidadeValida:
      quantidadeTotal - quantidadeTotalReembolsada - quantidadeCancelada,
    quantidadeParcial,
    quantidadeTotalReembolsada,
    quantidadeCancelada,
  };
}

// --- Montagem do CSV. Separador ";" e vírgula decimal (padrão Excel
// pt-BR), BOM UTF-8 para acentos, escapando células que começam com
// =/+/-/@ (proteção contra injeção de fórmula em campos de texto livre
// como nome da vendedora).

const SEPARADOR = ";";
const QUEBRA_LINHA = "\r\n";

function celulaCSV(valor: string) {
  let texto = valor;

  if (/^[=+\-@]/.test(texto)) {
    texto = `'${texto}`;
  }

  if (texto.includes(SEPARADOR) || texto.includes('"') || /[\n\r]/.test(texto)) {
    texto = `"${texto.replace(/"/g, '""')}"`;
  }

  return texto;
}

function linhaCSV(celulas: string[]) {
  return celulas.map(celulaCSV).join(SEPARADOR);
}

function formatarNumeroCSV(valor: { toString(): string }) {
  return Number(valor.toString()).toFixed(2).replace(".", ",");
}

const CABECALHO = [
  "Pedido",
  "Data",
  "Origem",
  "Vendedora",
  "Código da vendedora",
  "Valor original da venda",
  "Valor reembolsado",
  "Valor válido da venda",
  "Comissão %",
  "Comissão original",
  "Comissão estornada",
  "Comissão válida",
  "Status",
];

type VendaComVendedora = Prisma.PedidoGetPayload<{
  include: { vendedora: { select: { nome: true; codigo: true } } };
}>;

function montarLinhaVenda(venda: VendaComVendedora) {
  const { valorBaseValido, valorComissaoValido } =
    calcularValoresValidos(venda);
  const ehVendedora = venda.vendedoraId !== null;

  return linhaCSV([
    venda.numeroPedido ?? "—",
    formatarDataBR(venda.criadoEmShopify),
    ehVendedora ? "Vendedora" : "Site",
    ehVendedora ? (venda.vendedora?.nome ?? "—") : "—",
    ehVendedora ? (venda.vendedora?.codigo ?? "—") : "—",
    formatarNumeroCSV(venda.valorBaseComissao),
    formatarNumeroCSV(venda.valorBaseReembolsada),
    formatarNumeroCSV(valorBaseValido),
    formatarNumeroCSV(venda.comissaoPercentualSnapshot ?? new Prisma.Decimal(0)),
    formatarNumeroCSV(venda.valorComissao ?? new Prisma.Decimal(0)),
    formatarNumeroCSV(venda.valorComissaoReembolsada),
    formatarNumeroCSV(valorComissaoValido),
    formatarStatusFinanceiro(venda.statusFinanceiro),
  ]);
}

function montarLinhasResumo(
  resumo: ResumoRelatorio,
  extras: {
    resumoVendedoras?: ResumoRelatorio;
    resumoSite?: ResumoRelatorio;
  },
) {
  const linhas = [
    "",
    linhaCSV(["RESUMO DO PERÍODO", ""]),
    linhaCSV(["Total vendido original", formatarNumeroCSV(resumo.totalVendidoOriginal)]),
    linhaCSV(["Total reembolsado", formatarNumeroCSV(resumo.totalReembolsado)]),
    linhaCSV(["Total vendido válido", formatarNumeroCSV(resumo.totalVendidoValido)]),
    linhaCSV([
      "Total de comissões originais",
      formatarNumeroCSV(resumo.totalComissaoOriginal),
    ]),
    linhaCSV([
      "Total de comissões estornadas",
      formatarNumeroCSV(resumo.totalComissaoEstornada),
    ]),
    linhaCSV([
      "Total de comissões válidas",
      formatarNumeroCSV(resumo.totalComissaoValida),
    ]),
    linhaCSV(["Quantidade total de pedidos", String(resumo.quantidadeTotal)]),
    linhaCSV(["Quantidade de pedidos válidos", String(resumo.quantidadeValida)]),
    linhaCSV([
      "Quantidade parcialmente reembolsada",
      String(resumo.quantidadeParcial),
    ]),
    linhaCSV([
      "Quantidade totalmente reembolsada",
      String(resumo.quantidadeTotalReembolsada),
    ]),
    linhaCSV(["Quantidade cancelada", String(resumo.quantidadeCancelada)]),
  ];

  if (extras.resumoVendedoras && extras.resumoSite) {
    linhas.push(
      "",
      linhaCSV([
        "Total de vendas atribuídas às vendedoras",
        formatarNumeroCSV(extras.resumoVendedoras.totalVendidoValido),
      ]),
      linhaCSV([
        "Total de vendas do site sem indicação",
        formatarNumeroCSV(extras.resumoSite.totalVendidoValido),
      ]),
      linhaCSV([
        "Total de comissões geradas pelas vendedoras",
        formatarNumeroCSV(extras.resumoVendedoras.totalComissaoValida),
      ]),
    );
  }

  return linhas;
}

function gerarNomeArquivoRelatorio(
  origem: OrigemRelatorio,
  tipoPeriodo: TipoPeriodoRelatorio,
  intervalo: { inicio: Date; fim: Date },
) {
  const origemSlug =
    origem.tipo === "geral"
      ? "geral"
      : origem.tipo === "vendedoras"
        ? "vendedoras"
        : origem.tipo === "site"
          ? "site"
          : origem.vendedoraCodigo;

  let periodoSlug: string;

  if (tipoPeriodo === "dia") {
    periodoSlug = formatarDataISOSaoPaulo(intervalo.inicio);
  } else if (tipoPeriodo === "semana") {
    periodoSlug = `${formatarDataISOSaoPaulo(intervalo.inicio)}-a-${formatarDataISOSaoPaulo(intervalo.fim)}`;
  } else {
    periodoSlug = formatarDataISOSaoPaulo(intervalo.inicio).slice(0, 7);
  }

  return `relatorio-${origemSlug}-${periodoSlug}.csv`;
}

// Monta o where a partir da origem. Independente de construirWhereVendas
// (que é exclusiva das telas de vendas atribuídas) — o relatório precisa
// enxergar vendas do site quando a origem pedir (Geral/Site), então não
// reaproveita aquela função de propósito.
function construirWhereRelatorio(
  origem: OrigemRelatorio,
  intervalo: { inicio: Date; fim: Date },
): Prisma.PedidoWhereInput {
  const where: Prisma.PedidoWhereInput = {
    criadoEmShopify: { gte: intervalo.inicio, lte: intervalo.fim },
  };

  if (origem.tipo === "vendedoras") {
    where.vendedoraId = { not: null };
  } else if (origem.tipo === "vendedora") {
    where.vendedoraId = origem.vendedoraId;
  } else if (origem.tipo === "site") {
    where.vendedoraId = null;
  }
  // "geral": sem filtro adicional — vendedoras + site.

  return where;
}

export async function gerarRelatorioCSV(
  origem: OrigemRelatorio,
  tipoPeriodo: TipoPeriodoRelatorio,
  dataReferencia: Date,
) {
  const intervalo = calcularIntervaloRelatorio(tipoPeriodo, dataReferencia);
  const where = construirWhereRelatorio(origem, intervalo);

  const [vendas, resumo] = await Promise.all([
    db.pedido.findMany({
      where,
      include: { vendedora: { select: { nome: true, codigo: true } } },
      orderBy: { criadoEmShopify: "asc" },
    }),
    calcularResumoRelatorio(where),
  ]);

  let resumoVendedoras: ResumoRelatorio | undefined;
  let resumoSite: ResumoRelatorio | undefined;

  if (origem.tipo === "geral") {
    const whereBase = { criadoEmShopify: where.criadoEmShopify };
    [resumoVendedoras, resumoSite] = await Promise.all([
      calcularResumoRelatorio({ ...whereBase, vendedoraId: { not: null } }),
      calcularResumoRelatorio({ ...whereBase, vendedoraId: null }),
    ]);
  }

  const BOM = String.fromCharCode(0xfeff);
  const linhas = [
    linhaCSV(CABECALHO),
    ...vendas.map(montarLinhaVenda),
    ...montarLinhasResumo(resumo, { resumoVendedoras, resumoSite }),
  ];

  const conteudo = BOM + linhas.join(QUEBRA_LINHA);
  const nomeArquivo = gerarNomeArquivoRelatorio(origem, tipoPeriodo, intervalo);

  return { conteudo, nomeArquivo };
}
