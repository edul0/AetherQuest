// Remonta a cada navegacao: entrada suave entre telas.
// So opacidade (sem transform/filter) para nao quebrar elementos position: fixed.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="aq-route">{children}</div>;
}
