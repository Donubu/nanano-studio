/**
 * Panel de ajustes de un nodo: columna a la derecha del canvas y, en teléfono, hoja
 * sobre la mitad inferior para seguir viendo el nodo.
 */
export const sidePanelClass =
  "flex flex-col overflow-hidden border-border bg-background h-full w-[360px] border-l max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:h-[60%] max-md:w-auto max-md:rounded-t-2xl max-md:border-t max-md:border-l-0 max-md:shadow-2xl";

/** Cerrar un panel: en teléfono, área cómoda para el dedo. */
export const closePanelClass =
  "inline-flex shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground max-md:-my-2 max-md:-mr-2 max-md:h-11 max-md:w-11";
