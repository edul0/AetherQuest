import MesaClient from "@/src/components/vtt/MesaClient";

type MesaPageProps = {
  searchParams?: {
    convite?: string;
    invite?: string;
    papel?: string;
  };
};

export default function MesaPage({ searchParams }: MesaPageProps) {
  const inviteCode =
    typeof searchParams?.convite === "string"
      ? searchParams.convite
      : typeof searchParams?.invite === "string"
        ? searchParams.invite
        : undefined;

  const papel = searchParams?.papel === "mestre" || searchParams?.papel === "jogador" ? searchParams.papel : undefined;

  return <MesaClient inviteCode={inviteCode} initialRole={papel} />;
}
