import { useEffect, useRef, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  atualizarVendedora,
  criarVendedora,
  desativarVendedora,
  listarVendedoras,
  reativarVendedora,
} from "../models/vendedora.server";

// O campo `shop.primaryDomain.url` não exige nenhum access scope adicional:
// é informação básica da loja, disponível para qualquer app autenticado.
async function buscarUrlPrimariaDaLoja(
  admin: Awaited<ReturnType<typeof authenticate.admin>>["admin"],
) {
  try {
    const response = await admin.graphql(
      `#graphql
        query LojaUrlPrimaria {
          shop {
            primaryDomain {
              url
            }
          }
        }`,
    );
    const { data } = await response.json();
    return (data?.shop?.primaryDomain?.url as string | undefined) ?? null;
  } catch {
    return null;
  }
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const [vendedorasDb, lojaUrl] = await Promise.all([
    listarVendedoras(),
    buscarUrlPrimariaDaLoja(admin),
  ]);

  return {
    lojaUrl,
    vendedoras: vendedorasDb.map((vendedora) => ({
      id: vendedora.id,
      nome: vendedora.nome,
      codigo: vendedora.codigo,
      comissaoPercentual: vendedora.comissaoPercentual.toString(),
      ativa: vendedora.ativa,
      link: lojaUrl ? `${lojaUrl}/?ref=${vendedora.codigo}` : null,
    })),
  };
};

type VendedoraListItem = ReturnType<
  typeof useLoaderData<typeof loader>
>["vendedoras"][number];

type ActionResponse = { ok: true } | { ok: false; error: string };

export const action = async ({
  request,
}: ActionFunctionArgs): Promise<ActionResponse> => {
  await authenticate.admin(request);

  const formData = await request.formData();
  const intent = formData.get("intent");

  try {
    if (intent === "criar") {
      const nome = String(formData.get("nome") ?? "");
      const codigo = String(formData.get("codigo") ?? "").trim();
      const comissaoPercentual = Number(formData.get("comissaoPercentual"));

      await criarVendedora({
        nome,
        codigo: codigo || undefined,
        comissaoPercentual,
      });

      return { ok: true };
    }

    if (intent === "desativar" || intent === "reativar") {
      const id = String(formData.get("id") ?? "");

      if (!id) {
        throw new Error("Vendedora não encontrada.");
      }

      if (intent === "desativar") {
        await desativarVendedora(id);
      } else {
        await reativarVendedora(id);
      }

      return { ok: true };
    }

    if (intent === "editar") {
      const id = String(formData.get("id") ?? "");

      if (!id) {
        throw new Error("Vendedora não encontrada.");
      }

      const nome = String(formData.get("nome") ?? "");
      const codigo = String(formData.get("codigo") ?? "");
      const comissaoPercentual = Number(formData.get("comissaoPercentual"));

      await atualizarVendedora(id, { nome, codigo, comissaoPercentual });

      return { ok: true };
    }

    if (intent === "atualizar_comissao") {
      const id = String(formData.get("id") ?? "");

      if (!id) {
        throw new Error("Vendedora não encontrada.");
      }

      const comissaoPercentual = Number(formData.get("comissaoPercentual"));

      await atualizarVendedora(id, { comissaoPercentual });

      return { ok: true };
    }

    throw new Error("Ação inválida.");
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro inesperado.",
    };
  }
};

export default function Vendedoras() {
  const { vendedoras } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Vendedoras">
      <NovaVendedoraModal />

      <s-section>
        {vendedoras.length === 0 ? (
          <s-paragraph>
            Nenhuma vendedora cadastrada ainda. Utilize o botão &quot;Nova
            vendedora&quot; para começar.
          </s-paragraph>
        ) : (
          <s-table variant="auto">
            <s-table-header-row>
              <s-table-header listSlot="primary">Nome</s-table-header>
              <s-table-header listSlot="secondary">Código</s-table-header>
              <s-table-header format="numeric">Comissão</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Link</s-table-header>
              <s-table-header>Ações</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {vendedoras.map((vendedora) => (
                <VendedoraLinha key={vendedora.id} vendedora={vendedora} />
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}

function VendedoraLinha({ vendedora }: { vendedora: VendedoraListItem }) {
  const statusFetcher = useFetcher<typeof action>();
  const isStatusBusy = statusFetcher.state !== "idle";
  const proximaAcao = vendedora.ativa ? "desativar" : "reativar";

  return (
    <s-table-row>
      <s-table-cell>
        <s-link href={`/app/vendedoras/${vendedora.id}`}>
          {vendedora.nome}
        </s-link>
      </s-table-cell>
      <s-table-cell>{vendedora.codigo}</s-table-cell>
      <s-table-cell>
        <ComissaoRapida vendedora={vendedora} />
      </s-table-cell>
      <s-table-cell>
        <s-badge tone={vendedora.ativa ? "success" : "neutral"}>
          {vendedora.ativa ? "Ativa" : "Inativa"}
        </s-badge>
      </s-table-cell>
      <s-table-cell>
        <LinkVendedora link={vendedora.link} />
      </s-table-cell>
      <s-table-cell>
        <s-stack direction="inline" gap="base">
          <EditarVendedoraModal vendedora={vendedora} />
          <s-button
            variant="tertiary"
            tone={vendedora.ativa ? "critical" : "neutral"}
            {...(isStatusBusy ? { loading: true } : {})}
            onClick={() =>
              statusFetcher.submit(
                { intent: proximaAcao, id: vendedora.id },
                { method: "POST" },
              )
            }
          >
            {vendedora.ativa ? "Desativar" : "Reativar"}
          </s-button>
        </s-stack>
      </s-table-cell>
    </s-table-row>
  );
}

function ComissaoRapida({ vendedora }: { vendedora: VendedoraListItem }) {
  const fetcher = useFetcher<typeof action>();
  const isSubmitting = fetcher.state !== "idle";
  const [valor, setValor] = useState(vendedora.comissaoPercentual);

  useEffect(() => {
    if (fetcher.state === "idle") {
      setValor(vendedora.comissaoPercentual);
    }
    // Re-sincroniza somente quando o valor confirmado no servidor muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendedora.comissaoPercentual]);

  const erro = fetcher.data && !fetcher.data.ok ? fetcher.data.error : undefined;
  const alterado = valor !== vendedora.comissaoPercentual;

  const salvar = () => {
    if (!alterado || isSubmitting) {
      return;
    }

    fetcher.submit(
      {
        intent: "atualizar_comissao",
        id: vendedora.id,
        comissaoPercentual: valor,
      },
      { method: "POST" },
    );
  };

  return (
    <s-stack direction="inline" gap="base">
      <s-number-field
        label="Comissão"
        labelAccessibilityVisibility="exclusive"
        min={0}
        max={100}
        step={0.01}
        suffix="%"
        value={valor}
        onChange={(event) => setValor(event.currentTarget.value)}
      />
      <s-button
        variant="tertiary"
        disabled={!alterado || isSubmitting}
        {...(isSubmitting ? { loading: true } : {})}
        onClick={salvar}
      >
        Salvar
      </s-button>
      {erro && <s-text tone="critical">{erro}</s-text>}
    </s-stack>
  );
}

function LinkVendedora({ link }: { link: string | null }) {
  const [copiado, setCopiado] = useState(false);
  const [falhaAoCopiar, setFalhaAoCopiar] = useState(false);

  useEffect(() => {
    if (!copiado) {
      return;
    }

    const timeout = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(timeout);
  }, [copiado]);

  if (!link) {
    return <s-text color="subdued">Domínio da loja indisponível</s-text>;
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setFalhaAoCopiar(false);
      setCopiado(true);
    } catch {
      setFalhaAoCopiar(true);
    }
  };

  return (
    <s-stack direction="inline" gap="base">
      <s-button variant="tertiary" onClick={copiar}>
        {copiado ? "Copiado!" : "Copiar link"}
      </s-button>
      {falhaAoCopiar && (
        <s-text tone="critical">Não foi possível copiar</s-text>
      )}
    </s-stack>
  );
}

function EditarVendedoraModal({ vendedora }: { vendedora: VendedoraListItem }) {
  const fetcher = useFetcher<typeof action>();
  const modalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null);
  const modalId = `modal-editar-vendedora-${vendedora.id}`;

  const [nome, setNome] = useState(vendedora.nome);
  const [codigo, setCodigo] = useState(vendedora.codigo);
  const [comissaoPercentual, setComissaoPercentual] = useState(
    vendedora.comissaoPercentual,
  );

  const isSubmitting = fetcher.state !== "idle";
  const erro = fetcher.data && !fetcher.data.ok ? fetcher.data.error : undefined;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      modalRef.current?.hideOverlay();
    }
  }, [fetcher.state, fetcher.data]);

  const restaurarValoresAtuais = () => {
    setNome(vendedora.nome);
    setCodigo(vendedora.codigo);
    setComissaoPercentual(vendedora.comissaoPercentual);
  };

  const handleSalvar = () => {
    fetcher.submit(
      {
        intent: "editar",
        id: vendedora.id,
        nome,
        codigo,
        comissaoPercentual,
      },
      { method: "POST" },
    );
  };

  return (
    <>
      <s-button variant="tertiary" command="--show" commandFor={modalId}>
        Editar
      </s-button>

      <s-modal
        id={modalId}
        heading={`Editar ${vendedora.nome}`}
        ref={modalRef}
        onShow={restaurarValoresAtuais}
      >
        <s-stack direction="block" gap="base">
          {erro && (
            <s-banner tone="critical" heading="Não foi possível salvar">
              <s-paragraph>{erro}</s-paragraph>
            </s-banner>
          )}
          <s-text-field
            label="Nome"
            name="nome"
            required
            value={nome}
            onChange={(event) => setNome(event.currentTarget.value)}
          />
          <s-text-field
            label="Código"
            name="codigo"
            required
            details="Usado no link de indicação. Alterar o código muda o link imediatamente."
            value={codigo}
            onChange={(event) => setCodigo(event.currentTarget.value)}
          />
          <s-number-field
            label="Comissão (%)"
            name="comissaoPercentual"
            min={0}
            max={100}
            step={0.01}
            suffix="%"
            required
            value={comissaoPercentual}
            onChange={(event) =>
              setComissaoPercentual(event.currentTarget.value)
            }
          />
        </s-stack>

        <s-button
          slot="primary-action"
          variant="primary"
          {...(isSubmitting ? { loading: true } : {})}
          onClick={handleSalvar}
        >
          Salvar
        </s-button>
        <s-button
          slot="secondary-actions"
          command="--hide"
          commandFor={modalId}
        >
          Cancelar
        </s-button>
      </s-modal>
    </>
  );
}

function NovaVendedoraModal() {
  const fetcher = useFetcher<typeof action>();
  const modalRef = useRef<HTMLElementTagNameMap["s-modal"]>(null);

  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [comissaoPercentual, setComissaoPercentual] = useState("");

  const isSubmitting = fetcher.state !== "idle";
  const erro =
    fetcher.data && !fetcher.data.ok ? fetcher.data.error : undefined;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      setNome("");
      setCodigo("");
      setComissaoPercentual("");
      modalRef.current?.hideOverlay();
    }
  }, [fetcher.state, fetcher.data]);

  const handleSalvar = () => {
    fetcher.submit(
      { intent: "criar", nome, codigo, comissaoPercentual },
      { method: "POST" },
    );
  };

  return (
    <>
      <s-button
        slot="primary-action"
        command="--show"
        commandFor="modal-nova-vendedora"
      >
        Nova vendedora
      </s-button>

      <s-modal
        id="modal-nova-vendedora"
        heading="Nova vendedora"
        ref={modalRef}
      >
        <s-stack direction="block" gap="base">
          {erro && (
            <s-banner tone="critical" heading="Não foi possível salvar">
              <s-paragraph>{erro}</s-paragraph>
            </s-banner>
          )}
          <s-text-field
            label="Nome"
            name="nome"
            required
            value={nome}
            onChange={(event) => setNome(event.currentTarget.value)}
          />
          <s-text-field
            label="Código (opcional)"
            name="codigo"
            details='Se não for informado, será gerado automaticamente a partir do nome (ex: "ana-julia").'
            value={codigo}
            onChange={(event) => setCodigo(event.currentTarget.value)}
          />
          <s-number-field
            label="Comissão (%)"
            name="comissaoPercentual"
            min={0}
            max={100}
            step={0.01}
            suffix="%"
            required
            value={comissaoPercentual}
            onChange={(event) =>
              setComissaoPercentual(event.currentTarget.value)
            }
          />
        </s-stack>

        <s-button
          slot="primary-action"
          variant="primary"
          {...(isSubmitting ? { loading: true } : {})}
          onClick={handleSalvar}
        >
          Salvar
        </s-button>
        <s-button
          slot="secondary-actions"
          command="--hide"
          commandFor="modal-nova-vendedora"
        >
          Cancelar
        </s-button>
      </s-modal>
    </>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
