import { Prisma } from "@prisma/client";
import db from "../db.server";
import { buscarVendedoraPorCodigo } from "./vendedora.server";
import type { PeriodoFiltro } from "./periodo";

const NOME_ATRIBUTO_REF = "__seller_ref";
const TAMANHO_PAGINA = 20;

// Brasil não usa horário de verão desde 2019, então America/Sao_Paulo é um
// offset fixo (UTC-3) — não é necessário calcular DST. Exportados para
// reuso pelo módulo de relatórios (mesmo tratamento de fuso em todo o app).
export const OFFSET_SAO_PAULO_MS = -3 * 60 * 60 * 1000;

export function inicioDoDiaEmSaoPaulo(referencia: Date) {
  const localMs = referencia.getTime() + OFFSET_SAO_PAULO_MS;
  const localDate = new Date(localMs);
  localDate.setUTCHours(0, 0, 0, 0);
  return new Date(localDate.getTime() - OFFSET_SAO_PAULO_MS);
}

export function inicioDoMesEmSaoPaulo(referencia: Date) {
  const localMs = referencia.getTime() + OFFSET_SAO_PAULO_MS;
  const localDate = new Date(localMs);
  localDate.setUTCDate(1);
  localDate.setUTCHours(0, 0, 0, 0);
  return new Date(localDate.getTime() - OFFSET_SAO_PAULO_MS);
}

function calcularIntervaloPeriodo(periodo: PeriodoFiltro, agora: Date) {
  if (periodo === "hoje") {
    return { inicio: inicioDoDiaEmSaoPaulo(agora), fim: agora };
  }

  if (periodo === "7dias") {
    return { inicio: new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000), fim: agora };
  }

  if (periodo === "30dias") {
    return { inicio: new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000), fim: agora };
  }

  if (periodo === "mes") {
    return { inicio: inicioDoMesEmSaoPaulo(agora), fim: agora };
  }

  return null;
}

export type FiltroVendas = {
  vendedoraId?: string;
  periodo: PeriodoFiltro;
};

// Deriva o valor atualmente válido de um pedido (após cancelamento/
// reembolso), sempre a partir do histórico original menos o que já foi
// estornado — nunca armazenado como coluna própria, para não arriscar
// desincronizar com os snapshots originais.
export function calcularValoresValidos(pedido: {
  valorBaseComissao: Prisma.Decimal;
  valorBaseReembolsada: Prisma.Decimal;
  valorComissao: Prisma.Decimal | null;
  valorComissaoReembolsada: Prisma.Decimal;
}) {
  const valorBaseValido = Prisma.Decimal.max(
    0,
    pedido.valorBaseComissao.minus(pedido.valorBaseReembolsada),
  );
  const valorComissaoValido = Prisma.Decimal.max(
    0,
    (pedido.valorComissao ?? new Prisma.Decimal(0)).minus(
      pedido.valorComissaoReembolsada,
    ),
  );

  return { valorBaseValido, valorComissaoValido };
}

function construirWhereVendas(filtro: FiltroVendas): Prisma.PedidoWhereInput {
  // Guarda permanente: /app, /app/vendas e /app/vendedoras/:id representam
  // exclusivamente vendas atribuídas a vendedoras. Agora que o sistema
  // também registra vendas do site (vendedoraId null), essa exclusão
  // explícita preserva o significado desses números sem precisar de
  // nenhuma outra mudança nessas telas. O relatório (módulo novo) usa sua
  // própria consulta em relatorio.server.ts, sem passar por esta função.
  const where: Prisma.PedidoWhereInput = { vendedoraId: { not: null } };

  if (filtro.vendedoraId) {
    where.vendedoraId = filtro.vendedoraId;
  }

  const intervalo = calcularIntervaloPeriodo(filtro.periodo, new Date());

  if (intervalo) {
    where.criadoEmShopify = { gte: intervalo.inicio, lte: intervalo.fim };
  }

  return where;
}

export type ResumoVendas = {
  totalVendido: Prisma.Decimal;
  totalComissao: Prisma.Decimal;
  quantidadeVendas: number;
  ticketMedio: Prisma.Decimal;
};

// Status que não contam mais como venda válida (cancelamento ou reembolso
// que zerou o pedido inteiro) — excluídos da soma E da contagem.
const STATUS_INVALIDOS: string[] = ["cancelado", "reembolso_total"];

// Sempre agrega os valores já gravados em Pedido (snapshots) — nunca
// recalcula a partir do percentual atual da Vendedora. O valor "válido"
// considera cancelamento/reembolso: valorBaseComissao/valorComissao
// (histórico original) menos valorBaseReembolsada/valorComissaoReembolsada
// (o que já foi estornado), nunca negativo.
export async function calcularResumoVendas(
  filtro: FiltroVendas,
): Promise<ResumoVendas> {
  const where: Prisma.PedidoWhereInput = {
    ...construirWhereVendas(filtro),
    statusFinanceiro: { notIn: STATUS_INVALIDOS },
  };

  const agregados = await db.pedido.aggregate({
    where,
    _sum: {
      valorBaseComissao: true,
      valorComissao: true,
      valorBaseReembolsada: true,
      valorComissaoReembolsada: true,
    },
    _count: true,
  });

  const totalVendidoBruto = agregados._sum.valorBaseComissao ?? new Prisma.Decimal(0);
  const totalComissaoBruta = agregados._sum.valorComissao ?? new Prisma.Decimal(0);
  const totalBaseReembolsada =
    agregados._sum.valorBaseReembolsada ?? new Prisma.Decimal(0);
  const totalComissaoReembolsada =
    agregados._sum.valorComissaoReembolsada ?? new Prisma.Decimal(0);

  const totalVendido = Prisma.Decimal.max(
    0,
    totalVendidoBruto.minus(totalBaseReembolsada),
  );
  const totalComissao = Prisma.Decimal.max(
    0,
    totalComissaoBruta.minus(totalComissaoReembolsada),
  );
  const quantidadeVendas = agregados._count;
  const ticketMedio =
    quantidadeVendas > 0
      ? totalVendido.dividedBy(quantidadeVendas).toDecimalPlaces(2)
      : new Prisma.Decimal(0);

  return { totalVendido, totalComissao, quantidadeVendas, ticketMedio };
}

export async function listarVendas(filtro: FiltroVendas, pagina: number) {
  const where = construirWhereVendas(filtro);
  const paginaAtual = Math.max(1, pagina);

  const [totalRegistros, vendas] = await Promise.all([
    db.pedido.count({ where }),
    db.pedido.findMany({
      where,
      include: { vendedora: { select: { id: true, nome: true } } },
      orderBy: { criadoEmShopify: "desc" },
      skip: (paginaAtual - 1) * TAMANHO_PAGINA,
      take: TAMANHO_PAGINA,
    }),
  ]);

  return {
    vendas,
    paginaAtual,
    totalPaginas: Math.max(1, Math.ceil(totalRegistros / TAMANHO_PAGINA)),
    totalRegistros,
  };
}

export type NotaAtributoShopify = {
  name: string;
  value: string;
};

// Formato REST clássico entregue pelo webhook orders/create (payloads de
// webhook continuam nesse formato independente da api_version do app).
export type PedidoShopifyWebhookPayload = {
  admin_graphql_api_id: string;
  name?: string | null;
  subtotal_price?: string | null;
  currency?: string | null;
  note_attributes?: NotaAtributoShopify[];
  created_at?: string | null;
};

export function extrairCodigoRefDoPedido(payload: PedidoShopifyWebhookPayload) {
  const atributo = payload.note_attributes?.find(
    (item) => item.name === NOME_ATRIBUTO_REF,
  );

  return atributo?.value?.trim() || null;
}

export type ResultadoProcessamentoPedido =
  | { status: "ja_processado"; shopifyOrderId: string }
  | { status: "registrado"; shopifyOrderId: string; vendedoraId: string }
  | {
      status: "registrado_site";
      shopifyOrderId: string;
      codigoRefTentado: string | null;
    };

// Todo orders/create válido é registrado — atribuído a uma vendedora ATIVA
// quando __seller_ref corresponde a uma, ou como venda do Site (sem
// vendedora, sem comissão) em qualquer outro caso: sem ref nenhuma, código
// inexistente, ou vendedora inativa. Quando o código existiu mas era
// inválido/inativo, ele é preservado em codigoRef só para auditoria — a
// venda continua sendo tratada como Site (sem vínculo, sem comissão).
export async function processarPedidoParaComissao(
  payload: PedidoShopifyWebhookPayload,
): Promise<ResultadoProcessamentoPedido> {
  const shopifyOrderId = payload.admin_graphql_api_id;
  const codigoRefTentado = extrairCodigoRefDoPedido(payload);

  const vendedoraCandidata = codigoRefTentado
    ? await buscarVendedoraPorCodigo(codigoRefTentado)
    : null;
  const vendedora =
    vendedoraCandidata && vendedoraCandidata.ativa ? vendedoraCandidata : null;

  const valorBaseComissao = new Prisma.Decimal(payload.subtotal_price ?? "0");
  const comissaoPercentual = vendedora
    ? vendedora.comissaoPercentual
    : new Prisma.Decimal(0);
  const valorComissao = vendedora
    ? valorBaseComissao
        .times(comissaoPercentual)
        .dividedBy(100)
        .toDecimalPlaces(2)
    : new Prisma.Decimal(0);

  try {
    const pedido = await db.pedido.create({
      data: {
        shopifyOrderId,
        numeroPedido: payload.name ?? null,
        valorBaseComissao,
        moeda: payload.currency ?? "BRL",
        codigoRef: codigoRefTentado,
        vendedoraId: vendedora?.id ?? null,
        comissaoPercentualSnapshot: comissaoPercentual,
        valorComissao,
        criadoEmShopify: payload.created_at
          ? new Date(payload.created_at)
          : new Date(),
      },
    });

    if (vendedora) {
      return {
        status: "registrado",
        shopifyOrderId: pedido.shopifyOrderId,
        vendedoraId: vendedora.id,
      };
    }

    return {
      status: "registrado_site",
      shopifyOrderId: pedido.shopifyOrderId,
      codigoRefTentado,
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { status: "ja_processado", shopifyOrderId };
    }

    throw error;
  }
}

// Formato REST clássico entregue pelo webhook orders/cancelled (mesmo shape
// do Order já usado por orders/create).
export type PedidoCanceladoWebhookPayload = {
  admin_graphql_api_id: string;
  cancelled_at?: string | null;
};

export type ResultadoProcessamentoCancelamento =
  | { status: "ignorado_pedido_nao_encontrado" }
  | { status: "ja_cancelado"; shopifyOrderId: string }
  | { status: "cancelado"; shopifyOrderId: string };

// Cancelamento é um estado ABSOLUTO: zera o valor válido de uma vez, mesmo
// que o pedido já tivesse reembolsos parciais registrados antes. Nunca
// sobrescreve os snapshots originais (valorBaseComissao/valorComissao).
export async function processarCancelamentoPedido(
  payload: PedidoCanceladoWebhookPayload,
): Promise<ResultadoProcessamentoCancelamento> {
  const shopifyOrderId = payload.admin_graphql_api_id;

  const pedido = await db.pedido.findUnique({ where: { shopifyOrderId } });

  if (!pedido) {
    return { status: "ignorado_pedido_nao_encontrado" };
  }

  if (pedido.statusFinanceiro === "cancelado") {
    return { status: "ja_cancelado", shopifyOrderId };
  }

  await db.pedido.update({
    where: { id: pedido.id },
    data: {
      statusFinanceiro: "cancelado",
      valorBaseReembolsada: pedido.valorBaseComissao,
      valorComissaoReembolsada: pedido.valorComissao ?? new Prisma.Decimal(0),
      canceladoEm: payload.cancelled_at
        ? new Date(payload.cancelled_at)
        : new Date(),
    },
  });

  return { status: "cancelado", shopifyOrderId };
}

export type ItemReembolsoShopify = {
  id?: number;
  line_item_id?: number | null;
  quantity?: number | null;
  subtotal?: string | null;
  total_tax?: string | null;
};

// Campos usados apenas para o diagnóstico TEMPORÁRIO desta investigação —
// ainda não usados no cálculo (ver processarReembolsoPedido).
export type OrderAdjustmentShopify = {
  id?: number;
  amount?: string | null;
  tax_amount?: string | null;
  kind?: string | null;
  reason?: string | null;
};

// Formato REST clássico entregue pelo webhook refunds/create. order_id vem
// só como número (confirmado na documentação da Shopify) — é preciso montar
// o GID manualmente para localizar o Pedido, que armazena shopifyOrderId
// nesse formato.
export type ReembolsoShopifyWebhookPayload = {
  admin_graphql_api_id: string;
  order_id: number;
  refund_line_items?: ItemReembolsoShopify[];
  order_adjustments?: OrderAdjustmentShopify[];
};

export type ResultadoProcessamentoReembolso =
  | { status: "ignorado_pedido_nao_encontrado" }
  | { status: "ja_processado"; shopifyRefundId: string }
  | { status: "processado"; shopifyOrderId: string; valorBaseAplicado: string };

// Soma apenas refund_line_items (produto, já líquido de desconto) — nunca
// refund_shipping_lines, que fica de fora de propósito: frete reembolsado
// não reduz a base da comissão.
//
// refund_line_items[].subtotal é o valor CALCULADO/cheio da quantidade
// marcada para reembolso — não o valor customizado que o lojista digitou
// manualmente no Admin. Quando o lojista reduz esse valor (ex: reembolsar
// só R$100 de um item de R$600), a Shopify registra a diferença em
// order_adjustments com kind "refund_discrepancy". Confirmado com payload
// real de teste: subtotal 600 - discrepancy 500 = 100 (valor efetivamente
// reembolsado). Nunca usamos tax_amount da discrepância nem "transactions"
// (que pode incluir frete) — mesmo princípio de nunca incluir imposto/frete
// na base da comissão.
export async function processarReembolsoPedido(
  payload: ReembolsoShopifyWebhookPayload,
): Promise<ResultadoProcessamentoReembolso> {
  const shopifyRefundId = payload.admin_graphql_api_id;
  const shopifyOrderId = `gid://shopify/Order/${payload.order_id}`;

  const pedido = await db.pedido.findUnique({ where: { shopifyOrderId } });

  if (!pedido) {
    return { status: "ignorado_pedido_nao_encontrado" };
  }

  const somaSubtotalItens = (payload.refund_line_items ?? []).reduce(
    (soma, item) => soma.plus(new Prisma.Decimal(item.subtotal ?? "0")),
    new Prisma.Decimal(0),
  );

  const somaDiscrepancia = (payload.order_adjustments ?? [])
    .filter((adj) => adj.kind === "refund_discrepancy")
    .reduce(
      (soma, adj) => soma.plus(new Prisma.Decimal(adj.amount ?? "0")),
      new Prisma.Decimal(0),
    );

  const valorReembolsoProdutos = Prisma.Decimal.max(
    0,
    somaSubtotalItens.minus(somaDiscrepancia),
  );

  try {
    await db.$transaction(async (tx) => {
      // shopifyRefundId é @unique: reenvio do mesmo webhook cai aqui e
      // lança P2002, sem descontar duas vezes.
      await tx.reembolsoProcessado.create({
        data: {
          pedidoId: pedido.id,
          shopifyRefundId,
          valorBaseAplicado: valorReembolsoProdutos,
        },
      });

      // Trava a linha do Pedido pela duração da transação. O projeto usa o
      // isolamento padrão do Postgres (READ COMMITTED), onde um SELECT comum
      // não bloqueia nem impede escrita concorrente — por isso o FOR UPDATE
      // explícito é necessário aqui. Com a trava, se dois eventos do MESMO
      // pedido chegarem em paralelo (dois reembolsos, ou um reembolso e um
      // cancelamento), o segundo espera o primeiro confirmar e só então lê o
      // estado já atualizado, em vez de sobrescrevê-lo com um cálculo feito
      // sobre dado desatualizado.
      await tx.$queryRaw`SELECT id FROM "Pedido" WHERE id = ${pedido.id} FOR UPDATE`;

      const pedidoAtual = await tx.pedido.findUniqueOrThrow({
        where: { id: pedido.id },
      });

      const baseOriginal = pedidoAtual.valorBaseComissao;
      const comissaoOriginal = pedidoAtual.valorComissao ?? new Prisma.Decimal(0);
      const percentual =
        pedidoAtual.comissaoPercentualSnapshot ?? new Prisma.Decimal(0);

      // Nunca ultrapassa o valor original nem fica negativo, mesmo somando
      // vários reembolsos parciais ou reprocessando após um cancelamento
      // (Decimal.min/max protege os dois limites, incluindo arredondamento).
      const novaBaseReembolsada = Prisma.Decimal.min(
        baseOriginal,
        Prisma.Decimal.max(
          0,
          pedidoAtual.valorBaseReembolsada.plus(valorReembolsoProdutos),
        ),
      );

      // Sempre proporcional ao percentual snapshot desta venda — nunca
      // recalculado com a comissão atual da vendedora. Recomputado a partir
      // do total cumulativo (não incrementado) para não acumular erro de
      // arredondamento entre vários reembolsos parciais.
      const novaComissaoReembolsada = Prisma.Decimal.min(
        comissaoOriginal,
        Prisma.Decimal.max(
          0,
          novaBaseReembolsada.times(percentual).dividedBy(100).toDecimalPlaces(2),
        ),
      );

      const statusFinanceiro =
        pedidoAtual.statusFinanceiro === "cancelado"
          ? "cancelado"
          : novaBaseReembolsada.greaterThanOrEqualTo(baseOriginal)
            ? "reembolso_total"
            : novaBaseReembolsada.greaterThan(0)
              ? "reembolso_parcial"
              : "valido";

      await tx.pedido.update({
        where: { id: pedidoAtual.id },
        data: {
          valorBaseReembolsada: novaBaseReembolsada,
          valorComissaoReembolsada: novaComissaoReembolsada,
          statusFinanceiro,
        },
      });
    });

    return {
      status: "processado",
      shopifyOrderId,
      valorBaseAplicado: valorReembolsoProdutos.toString(),
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { status: "ja_processado", shopifyRefundId };
    }

    throw error;
  }
}
