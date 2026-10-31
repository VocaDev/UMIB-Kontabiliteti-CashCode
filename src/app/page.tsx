import Image from "next/image";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center gap-3">
      <Image src="/logo-mark.svg" alt="" width={40} height={40} />
      <span className="text-2xl font-medium tracking-tight">Kontix</span>
    </main>
  );
}
