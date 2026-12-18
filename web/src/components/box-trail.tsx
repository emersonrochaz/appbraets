/** Trilha de 20 (DESIGN.md §5): encontrada = mar, livre = contorno. */
export function BoxTrail({ found }: { found: number }) {
  return (
    <div role="img" aria-label={`${found} de 20 boxes encontrados`} className="grid grid-cols-10 gap-1.5">
      {Array.from({ length: 20 }, (_, i) => (
        <span
          key={i}
          className={`aspect-square rounded-full ${i < found ? "bg-mar" : "border-2 border-borda"}`}
        />
      ))}
    </div>
  );
}
