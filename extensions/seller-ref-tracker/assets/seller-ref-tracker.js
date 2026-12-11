(function () {
  "use strict";

  // Defina como false (ou remova este arquivo) para desativar os logs de
  // depuração temporários "[Seller Ref]" antes de publicar em produção.
  var SELLER_REF_DEBUG = false;

  // Atribuição de JORNADA, não de prazo: vive em sessionStorage (por aba),
  // não em cookie com validade de dias. Nasce no primeiro ?ref= válido,
  // sobrevive a navegação/F5 dentro da mesma aba, e não é herdada por uma
  // aba/jornada nova. Ver relatório da tarefa para detalhes.
  var STORAGE_KEY = "seller_ref";
  var VALIDATE_ENDPOINT = "/apps/seller-ref/validar";

  // Atributo PRIVADO do carrinho (prefixo "__" = convenção oficial da
  // Shopify): não aparece em cart.attributes via Liquid nem via Ajax API,
  // mas continua persistindo no carrinho e chega ao pedido depois do
  // checkout. Guarda somente o código da vendedora, nada mais.
  var CART_ATTRIBUTE_KEY = "__seller_ref";
  var CART_UPDATE_ENDPOINT = "/cart/update.js";

  function log() {
    if (!SELLER_REF_DEBUG || typeof console === "undefined") {
      return;
    }
    var args = ["[Seller Ref]"].concat(Array.prototype.slice.call(arguments));
    console.log.apply(console, args);
  }

  // Mesma normalização usada pelo model no backend (gerarCodigoVendedora),
  // reescrita em JS puro para rodar no navegador sem depender de libs Node.
  function normalizarCodigo(valor) {
    if (!valor) {
      return "";
    }

    return valor
      .normalize("NFD")
      .replace(new RegExp("[\\u0300-\\u036f]", "g"), "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function lerAtribuicao() {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY);
    } catch (erro) {
      log("[diagnóstico] sessionStorage indisponível para leitura:", erro);
      return null;
    }
  }

  function gravarAtribuicao(codigo) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, codigo);
    } catch (erro) {
      log("[diagnóstico] sessionStorage indisponível para escrita:", erro);
    }
  }

  // Transporta a atribuição da jornada (sessionStorage) para um atributo
  // PRIVADO do carrinho, para que fique disponível no pedido futuramente.
  // Roda em toda página (automático, sem depender de clique do cliente) e
  // SEMPRE reaplica o atributo no carrinho atual — mesmo que o valor
  // desejado não tenha mudado desde a última página. Isso é proposital: a
  // Shopify troca o carrinho por um novo e vazio depois de um checkout
  // concluído, e esse carrinho novo nunca teve o atributo definido. Uma
  // otimização anterior que pulava o POST quando "nada mudou" fazia com que
  // uma segunda compra na mesma aba, sem passar de novo por ?ref=, ficasse
  // sem atribuição — confiabilidade da atribuição importa mais aqui do que
  // evitar uma chamada leve a mais por página.
  function sincronizarCarrinho() {
    var desejado = lerAtribuicao() || "";

    var payload = { attributes: {} };
    payload.attributes[CART_ATTRIBUTE_KEY] = desejado;

    log(
      desejado
        ? "[carrinho] sincronizando atributo do carrinho com a atribuição da jornada:"
        : "[carrinho] limpando atributo do carrinho (jornada atual sem indicação):",
      desejado || "(vazio)",
    );

    fetch(CART_UPDATE_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (response) {
        log(
          "[carrinho][diagnóstico] resposta de /cart/update.js — status HTTP:",
          response.status,
        );

        if (!response.ok) {
          log(
            "[carrinho] falha ao sincronizar (status não-OK); a navegação " +
              "continua normalmente e tentaremos de novo na próxima página.",
          );
          return;
        }

        // Atributos privados (prefixo "__") não voltam no corpo da resposta
        // do Ajax Cart API por design da própria Shopify — a ausência dele
        // na resposta abaixo é esperada, não indica falha.
        log("[carrinho] sincronizado com sucesso.");
      })
      .catch(function (erroRede) {
        log(
          "[carrinho] falha de rede/proxy ao sincronizar com o carrinho — " +
            "navegação não foi afetada:",
          erroRede,
        );
      });
  }

  function validarCodigo(codigo) {
    var url = VALIDATE_ENDPOINT + "?codigo=" + encodeURIComponent(codigo);

    // DIAGNÓSTICO TEMPORÁRIO: registra status HTTP e corpo bruto da resposta
    // do App Proxy antes de decidir o resultado, para distinguir falha de
    // rede/proxy de resposta não-JSON (ex.: página de senha da loja) de uma
    // resposta JSON legítima do backend. Remover junto com SELLER_REF_DEBUG.
    return fetch(url, { credentials: "same-origin" })
      .then(function (response) {
        log(
          "[diagnóstico] resposta do proxy — status HTTP:",
          response.status,
          "content-type:",
          response.headers.get("content-type"),
        );

        return response.text().then(function (corpoBruto) {
          log(
            "[diagnóstico] resposta do proxy — corpo bruto (300 primeiros chars):",
            corpoBruto.slice(0, 300),
          );

          if (!response.ok) {
            log("[diagnóstico] motivo: proxy/HTTP retornou status não-OK.");
            return { valido: false, motivo: "http_nao_ok" };
          }

          try {
            return JSON.parse(corpoBruto);
          } catch (erroParse) {
            log(
              "[diagnóstico] motivo: corpo da resposta não é JSON válido " +
                "(possível redirecionamento, ex.: senha da loja, interceptando o proxy).",
              erroParse,
            );
            return { valido: false, motivo: "resposta_nao_json" };
          }
        });
      })
      .catch(function (erroRede) {
        log("[diagnóstico] motivo: falha de rede/proxy ao chamar o endpoint:", erroRede);
        return { valido: false, motivo: "erro_rede" };
      });
  }

  function iniciar() {
    var atribuicaoAtual = lerAtribuicao();
    var params = new URLSearchParams(window.location.search);
    var refBruto = params.get("ref");

    if (!refBruto) {
      log("nenhum ?ref= nesta página. atribuição atual:", atribuicaoAtual || "(nenhuma)");
      sincronizarCarrinho();
      return;
    }

    var codigo = normalizarCodigo(refBruto);

    if (!codigo) {
      log("?ref= presente porém vazio/inválido após normalização, ignorado.");
      sincronizarCarrinho();
      return;
    }

    log("ref detectado na URL:", codigo);

    validarCodigo(codigo).then(function (resultado) {
      if (resultado && resultado.valido) {
        var codigoConfirmado = resultado.codigo || codigo;
        gravarAtribuicao(codigoConfirmado);
        log("atribuição capturada:", codigoConfirmado);
      } else if (resultado && resultado.motivo) {
        // Falha TÉCNICA (servidor gratuito hibernando, timeout do App Proxy,
        // resposta não-JSON): não sabemos se o código é inválido, então ele
        // é guardado provisoriamente. O backend revalida o código no
        // orders/create e trata código inexistente/inativo como venda do
        // Site, então isso nunca gera comissão indevida.
        gravarAtribuicao(codigo);
        log("validação indisponível — atribuição provisória:", codigo, "(motivo: " + resultado.motivo + ")");
      } else {
        log(
          "código inválido ou vendedora inativa — atribuição existente preservada:",
          atribuicaoAtual || "(nenhuma)",
          resultado && resultado.motivo ? "(motivo: " + resultado.motivo + ")" : "",
        );
      }

      sincronizarCarrinho();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
