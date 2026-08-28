/*
  Warnings:

  - You are about to drop the column `valorTotal` on the `Pedido` table. All the data in the column will be lost.
  - Added the required column `codigoRef` to the `Pedido` table without a default value. This is not possible if the table is not empty.
  - Added the required column `criadoEmShopify` to the `Pedido` table without a default value. This is not possible if the table is not empty.
  - Added the required column `valorBaseComissao` to the `Pedido` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Pedido" DROP COLUMN "valorTotal",
ADD COLUMN     "codigoRef" TEXT NOT NULL,
ADD COLUMN     "criadoEmShopify" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "valorBaseComissao" DECIMAL(12,2) NOT NULL;
