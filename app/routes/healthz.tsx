// Health check leve para o Render (e para um keep-alive opcional).
// NÃO acessa o banco de propósito: pings frequentes manteriam o Neon
// acordado e esgotariam as horas de computação do plano gratuito.
export const loader = () =>
  new Response("ok", {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
