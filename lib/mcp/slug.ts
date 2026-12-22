// Mismo slug que usa la navegación de la app (contexts/navigation-context.tsx
// es "use client", por eso no se importa desde el servidor).
export function generateSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}
