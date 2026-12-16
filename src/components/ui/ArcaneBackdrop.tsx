import React from "react";

/**
 * Fundo das telas fora da mesa: preto quente de fita, uma faixa de tracking
 * que atravessa a tela devagar de tempos em tempos e vinheta de lente.
 * Tudo em CSS (transform/opacity), pointer-events: none. Some durante a mesa
 * (body[data-aq-stage="table"]) para nao gastar GPU com o tabuleiro.
 */
export function ArcaneBackdrop() {
  return (
    <div className="aq-backdrop aq-tape-backdrop" aria-hidden="true">
      <div className="aq-tape-glow" />
      <div className="aq-tape-tracking" />
      <div className="aq-vignette" />
    </div>
  );
}
