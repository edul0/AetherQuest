"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { displayFont as cinzel, bodyFont as inter, osdFont as osd } from "@/src/lib/fonts";
import HomeScene from "@/src/components/home/HomeScene";
import { getSessionWithTimeout } from "@/src/lib/supabase";


export default function HomePage() {
  const router = useRouter();
  const [going, setGoing] = useState<string | null>(null);

  const go = async (path: string) => {
    if (going) return;
    setGoing(path);
    // nunca prende o botao: se o Supabase demorar, segue para a pagina (ela cuida do login)
    const fallback = window.setTimeout(() => setGoing(null), 8000);
    try {
      const { session, timedOut } = await getSessionWithTimeout(3500);
      router.push(session || timedOut ? path : `/login?next=${encodeURIComponent(path)}`);
    } catch (error) {
      console.error("[home] erro ao verificar sessão", error);
      router.push(`/login?next=${encodeURIComponent(path)}`);
    } finally {
      window.clearTimeout(fallback);
      setGoing(null);
    }
  };

  return (
    <main className={`aq-page aq-home aq-home-deck ${inter.className}`}>
      <HomeScene titleClass={cinzel.className} osdClass={osd.className} going={going} onGo={(path) => void go(path)} />

    </main>
  );
}
