import MesaClient from "@/src/components/vtt/MesaClient";

type MesaPageProps = {
  searchParams?: Promise<{
    convite?: string;
    invite?: string;
  }>;
};

export default async function MesaPage({ searchParams }: MesaPageProps) {
  const params = await searchParams;
  const inviteCode =
    typeof params?.convite === "string"
      ? params.convite
      : typeof params?.invite === "string"
        ? params.invite
        : undefined;

  return <MesaClient inviteCode={inviteCode} />;
}
