/** Esqueleto enquanto a tela carrega. */
export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
      <span className="h-9 w-40 animate-pulse rounded-xl bg-uva" />
      <span className="h-32 animate-pulse rounded-3xl bg-uva" />
      <span className="h-16 animate-pulse rounded-2xl bg-uva" />
      <span className="h-16 animate-pulse rounded-2xl bg-uva" />
    </div>
  );
}
