const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Todas las palabras buscadas aparecen en el texto, sin importar tildes ni orden. */
export function matchesText(text: string, query: string): boolean {
  const hay = plain(text);
  return plain(query).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export function matchesProject(p: { title: string; client_name: string | null }, query: string): boolean {
  return matchesText(`${p.client_name ?? ""} ${p.title}`, query);
}
