// M1 boot placeholder — the real Home page (brand intro, featured Offer, newest
// products) is implemented in M2 (plan.md T2.4).
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">DG AURA</h1>
      <p className="text-base opacity-75">
        Digital assets and ebooks for creators and small teams.
      </p>
    </main>
  );
}
