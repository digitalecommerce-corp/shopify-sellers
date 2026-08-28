-- CreateTable
CREATE TABLE "Vendedora" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "comissaoPercentual" DECIMAL(5,2) NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vendedora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pedido" (
    "id" TEXT NOT NULL,
    "shopifyOrderId" TEXT NOT NULL,
    "numeroPedido" TEXT,
    "valorTotal" DECIMAL(12,2) NOT NULL,
    "moeda" TEXT NOT NULL DEFAULT 'BRL',
    "vendedoraId" TEXT,
    "comissaoPercentualSnapshot" DECIMAL(5,2),
    "valorComissao" DECIMAL(12,2),
    "statusPagamento" TEXT,
    "pagoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Atribuicao" (
    "id" TEXT NOT NULL,
    "vendedoraId" TEXT NOT NULL,
    "codigoRef" TEXT NOT NULL,
    "token" TEXT,
    "expiraEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Atribuicao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Configuracao" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "validadeIndicacaoDias" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Configuracao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vendedora_codigo_key" ON "Vendedora"("codigo");

-- CreateIndex
CREATE INDEX "Vendedora_ativa_idx" ON "Vendedora"("ativa");

-- CreateIndex
CREATE UNIQUE INDEX "Pedido_shopifyOrderId_key" ON "Pedido"("shopifyOrderId");

-- CreateIndex
CREATE INDEX "Pedido_vendedoraId_idx" ON "Pedido"("vendedoraId");

-- CreateIndex
CREATE INDEX "Pedido_pagoEm_idx" ON "Pedido"("pagoEm");

-- CreateIndex
CREATE UNIQUE INDEX "Atribuicao_token_key" ON "Atribuicao"("token");

-- CreateIndex
CREATE INDEX "Atribuicao_codigoRef_idx" ON "Atribuicao"("codigoRef");

-- CreateIndex
CREATE INDEX "Atribuicao_vendedoraId_idx" ON "Atribuicao"("vendedoraId");

-- CreateIndex
CREATE UNIQUE INDEX "Configuracao_shop_key" ON "Configuracao"("shop");

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_vendedoraId_fkey" FOREIGN KEY ("vendedoraId") REFERENCES "Vendedora"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atribuicao" ADD CONSTRAINT "Atribuicao_vendedoraId_fkey" FOREIGN KEY ("vendedoraId") REFERENCES "Vendedora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
