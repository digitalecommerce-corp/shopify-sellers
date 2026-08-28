import db from "../db.server";

export type CriarVendedoraInput = {
  nome: string;
  codigo?: string;
  comissaoPercentual: number;
};

export type AtualizarVendedoraInput = {
  nome?: string;
  codigo?: string;
  comissaoPercentual?: number;
  ativa?: boolean;
};

// Transforma "Ana Júlia Souza" em "ana-julia-souza"
export function gerarCodigoVendedora(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Se "ana" já existir, gera "ana-2", "ana-3" etc.
async function gerarCodigoUnico(nome: string) {
  const base = gerarCodigoVendedora(nome);

  if (!base) {
    throw new Error("Não foi possível gerar um código para a vendedora.");
  }

  let codigo = base;
  let numero = 2;

  while (await db.vendedora.findUnique({ where: { codigo } })) {
    codigo = `${base}-${numero}`;
    numero++;
  }

  return codigo;
}

export async function listarVendedoras() {
  return db.vendedora.findMany({
    orderBy: [{ ativa: "desc" }, { nome: "asc" }],
  });
}

export async function contarVendedorasAtivas() {
  return db.vendedora.count({ where: { ativa: true } });
}

export async function buscarVendedora(id: string) {
  return db.vendedora.findUnique({
    where: { id },
  });
}

export async function buscarVendedoraPorCodigo(codigo: string) {
  return db.vendedora.findUnique({
    where: {
      codigo: gerarCodigoVendedora(codigo),
    },
  });
}

export async function criarVendedora(input: CriarVendedoraInput) {
  const nome = input.nome.trim();

  if (!nome) {
    throw new Error("O nome da vendedora é obrigatório.");
  }

  if (
    !Number.isFinite(input.comissaoPercentual) ||
    input.comissaoPercentual < 0 ||
    input.comissaoPercentual > 100
  ) {
    throw new Error("A comissão deve estar entre 0% e 100%.");
  }

  let codigo: string;

  if (input.codigo?.trim()) {
    codigo = gerarCodigoVendedora(input.codigo);

    if (!codigo) {
      throw new Error("Código da vendedora inválido.");
    }

    const existente = await db.vendedora.findUnique({
      where: { codigo },
    });

    if (existente) {
      throw new Error("Já existe uma vendedora com esse código.");
    }
  } else {
    codigo = await gerarCodigoUnico(nome);
  }

  return db.vendedora.create({
    data: {
      nome,
      codigo,
      comissaoPercentual: input.comissaoPercentual,
      ativa: true,
    },
  });
}

export async function atualizarVendedora(
  id: string,
  input: AtualizarVendedoraInput,
) {
  const data: {
    nome?: string;
    codigo?: string;
    comissaoPercentual?: number;
    ativa?: boolean;
  } = {};

  if (input.nome !== undefined) {
    const nome = input.nome.trim();

    if (!nome) {
      throw new Error("O nome da vendedora é obrigatório.");
    }

    data.nome = nome;
  }

  if (input.codigo !== undefined) {
    const codigo = gerarCodigoVendedora(input.codigo);

    if (!codigo) {
      throw new Error("Código da vendedora inválido.");
    }

    const existente = await db.vendedora.findUnique({
      where: { codigo },
    });

    if (existente && existente.id !== id) {
      throw new Error("Já existe uma vendedora com esse código.");
    }

    data.codigo = codigo;
  }

  if (input.comissaoPercentual !== undefined) {
    if (
      !Number.isFinite(input.comissaoPercentual) ||
      input.comissaoPercentual < 0 ||
      input.comissaoPercentual > 100
    ) {
      throw new Error("A comissão deve estar entre 0% e 100%.");
    }

    data.comissaoPercentual = input.comissaoPercentual;
  }

  if (input.ativa !== undefined) {
    data.ativa = input.ativa;
  }

  return db.vendedora.update({
    where: { id },
    data,
  });
}

export async function desativarVendedora(id: string) {
  return db.vendedora.update({
    where: { id },
    data: {
      ativa: false,
    },
  });
}

export async function reativarVendedora(id: string) {
  return db.vendedora.update({
    where: { id },
    data: {
      ativa: true,
    },
  });
}