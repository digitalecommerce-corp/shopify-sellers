-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "canceladoEm" TIMESTAMP(3),
ADD COLUMN     "statusFinanceiro" TEXT NOT NULL DEFAULT 'valido',
ADD COLUMN     "valorBaseReembolsada" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "valorComissaoReembolsada" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ReembolsoProcessado" (
    "id" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "shopifyRefundId" TEXT NOT NULL,
    "valorBaseAplicado" DECIMAL(12,2) NOT NULL,
    "processadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReembolsoProcessado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReembolsoProcessado_shopifyRefundId_key" ON "ReembolsoProcessado"("shopifyRefundId");

-- CreateIndex
CREATE INDEX "ReembolsoProcessado_pedidoId_idx" ON "ReembolsoProcessado"("pedidoId");

-- CreateIndex
CREATE INDEX "Pedido_statusFinanceiro_idx" ON "Pedido"("statusFinanceiro");

-- AddForeignKey
ALTER TABLE "ReembolsoProcessado" ADD CONSTRAINT "ReembolsoProcessado_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
