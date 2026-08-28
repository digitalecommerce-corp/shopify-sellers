export function formatarMoedaBRL(valor: { toString(): string } | string | number) {
  const numero = typeof valor === "number" ? valor : Number(valor.toString());

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(numero);
}

export function formatarDataBR(data: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
  }).format(data);
}

const LABELS_STATUS_FINANCEIRO: Record<string, string> = {
  valido: "Pago",
  reembolso_parcial: "Parcialmente reembolsado",
  reembolso_total: "Reembolsado",
  cancelado: "Cancelado",
};

export function formatarStatusFinanceiro(status: string) {
  return LABELS_STATUS_FINANCEIRO[status] ?? status;
}

export type TomBadge =
  | "auto"
  | "neutral"
  | "info"
  | "success"
  | "caution"
  | "warning"
  | "critical";

export function tomStatusFinanceiro(status: string): TomBadge {
  switch (status) {
    case "valido":
      return "success";
    case "reembolso_parcial":
      return "warning";
    case "reembolso_total":
    case "cancelado":
      return "critical";
    default:
      return "neutral";
  }
}
