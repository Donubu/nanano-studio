// Dirección visual: opciones de cámara, luz, estilo y efectos que se eligen en
// vez de escribirlas. Puro: lo usan la interfaz, el MCP y scripts/look-thumbs.ts.
//
// Lo elegido viaja DENTRO del prompt, como un párrafo final ("Dirección visual:
// …"), así sirve con cualquier modelo y queda a la vista en el resultado.
// `splitPrompt` lo vuelve a separar al reutilizar un prompt.

export type LookKind = "image" | "video";

export interface LookOption {
  id: string;
  label: string;
  /** Lo que se agrega al prompt. Sin punto y coma: es el separador. */
  text: string;
}

export interface LookGroup {
  id: string;
  label: string;
  /** Cuántas se pueden combinar. */
  max: number;
  /** Solo para video. */
  videoOnly?: boolean;
  options: LookOption[];
}

export const LOOK_GROUPS: LookGroup[] = [
  {
    id: "movimiento", label: "Movimiento", max: 1, videoOnly: true,
    options: [
      { id: "camara-fija", label: "Cámara fija", text: "cámara fija sobre trípode, sin movimiento" },
      { id: "acercamiento", label: "Acercamiento", text: "la cámara avanza lentamente hacia el sujeto (dolly in)" },
      { id: "alejamiento", label: "Alejamiento", text: "la cámara retrocede lentamente y revela el entorno (dolly out)" },
      { id: "paneo", label: "Paneo", text: "paneo horizontal suave de la cámara (pan)" },
      { id: "tilt", label: "Paneo vertical", text: "la cámara gira de abajo hacia arriba (tilt up)" },
      { id: "travelling", label: "Travelling lateral", text: "travelling lateral que acompaña al sujeto (tracking shot)" },
      { id: "orbita", label: "Órbita", text: "la cámara gira en órbita alrededor del sujeto" },
      { id: "grua", label: "Grúa", text: "la cámara se eleva como en una grúa (crane up)" },
      { id: "camara-en-mano", label: "Cámara en mano", text: "cámara en mano con vibración natural" },
      { id: "zoom-rapido", label: "Zoom rápido", text: "zoom rápido y dramático hacia el sujeto (crash zoom)" },
    ],
  },
  {
    id: "plano", label: "Plano", max: 1,
    options: [
      { id: "detalle", label: "Detalle", text: "plano detalle de un elemento clave de la escena" },
      { id: "primer-plano", label: "Primer plano", text: "primer plano (close-up)" },
      { id: "plano-medio", label: "Plano medio", text: "plano medio, de la cintura hacia arriba" },
      { id: "plano-entero", label: "Plano entero", text: "plano entero, el sujeto completo en cuadro" },
      { id: "plano-general", label: "Plano general", text: "plano general amplio, el sujeto pequeño dentro del entorno (wide shot)" },
    ],
  },
  {
    id: "angulo", label: "Ángulo", max: 1,
    options: [
      { id: "altura-de-ojos", label: "Altura de ojos", text: "cámara a la altura de los ojos" },
      { id: "picado", label: "Picado", text: "ángulo picado, la cámara mira desde arriba" },
      { id: "contrapicado", label: "Contrapicado", text: "ángulo contrapicado, la cámara mira desde abajo" },
      { id: "cenital", label: "Cenital", text: "vista cenital, cámara perpendicular al suelo (top-down)" },
      { id: "holandes", label: "Inclinado", text: "plano holandés, horizonte inclinado (dutch angle)" },
      { id: "sobre-el-hombro", label: "Sobre el hombro", text: "encuadre por sobre el hombro (over the shoulder)" },
      { id: "subjetivo", label: "Subjetivo", text: "punto de vista en primera persona (POV)" },
    ],
  },
  {
    id: "lente", label: "Lente", max: 1,
    options: [
      { id: "gran-angular", label: "Gran angular", text: "lente gran angular de 24 mm" },
      { id: "normal", label: "Normal 50 mm", text: "lente de 50 mm, perspectiva natural" },
      { id: "retrato", label: "Retrato 85 mm", text: "lente de 85 mm con fondo muy desenfocado" },
      { id: "teleobjetivo", label: "Teleobjetivo", text: "teleobjetivo de 200 mm, fondo comprimido" },
      { id: "macro", label: "Macro", text: "lente macro, textura extrema y foco muy corto" },
      { id: "ojo-de-pez", label: "Ojo de pez", text: "lente ojo de pez, distorsión curva" },
      { id: "anamorfico", label: "Anamórfico", text: "lente anamórfico, desenfoque ovalado y destellos horizontales" },
    ],
  },
  {
    id: "luz", label: "Luz", max: 1,
    options: [
      { id: "hora-dorada", label: "Hora dorada", text: "luz cálida de hora dorada" },
      { id: "hora-azul", label: "Hora azul", text: "luz fría de hora azul, justo después del atardecer" },
      { id: "estudio", label: "Estudio suave", text: "luz suave y pareja de estudio" },
      { id: "sol-directo", label: "Sol directo", text: "luz dura de sol directo con sombras marcadas" },
      { id: "contraluz", label: "Contraluz", text: "contraluz que dibuja el borde del sujeto" },
      { id: "claroscuro", label: "Claroscuro", text: "claroscuro dramático, una sola fuente de luz lateral" },
      { id: "neon", label: "Neón", text: "luces de neón magenta y cian en la noche" },
      { id: "nublado", label: "Nublado", text: "luz difusa de día nublado" },
    ],
  },
  {
    id: "estilo", label: "Estilo", max: 1,
    options: [
      { id: "publicitario", label: "Publicitario", text: "fotografía publicitaria pulida, colores limpios" },
      { id: "cine", label: "Cine", text: "fotograma de cine con corrección de color cinematográfica" },
      { id: "documental", label: "Documental", text: "estilo documental, espontáneo y natural" },
      { id: "analogico", label: "Película 35 mm", text: "película análoga de 35 mm, grano y colores suaves" },
      { id: "blanco-y-negro", label: "Blanco y negro", text: "blanco y negro de alto contraste" },
      { id: "animacion-3d", label: "Animación 3D", text: "animación 3D estilizada, formas suaves" },
      { id: "ilustracion", label: "Ilustración", text: "ilustración plana de colores sólidos" },
      { id: "acuarela", label: "Acuarela", text: "pintura en acuarela con bordes sueltos" },
    ],
  },
  {
    id: "efectos", label: "Efectos", max: 3,
    options: [
      { id: "niebla", label: "Niebla", text: "niebla suave en el ambiente" },
      { id: "lluvia", label: "Lluvia", text: "lluvia visible y superficies mojadas" },
      { id: "particulas", label: "Partículas", text: "partículas de polvo flotando en la luz" },
      { id: "destello", label: "Destello", text: "destello de lente (lens flare)" },
      { id: "humo-de-color", label: "Humo de color", text: "humo de colores alrededor del sujeto" },
      { id: "estelas", label: "Estelas de luz", text: "estelas de luz por exposición larga" },
      { id: "confeti", label: "Confeti", text: "confeti cayendo" },
      { id: "reflejos", label: "Reflejos", text: "reflejos a través de un vidrio en primer plano" },
    ],
  },
];

const PREFIX = "Dirección visual:";
const all = LOOK_GROUPS.flatMap((g) => g.options.map((o) => ({ ...o, group: g })));
const byId = new Map(all.map((o) => [o.id, o]));

export const LOOK_IDS = all.map((o) => o.id);

export const groupsFor = (kind: LookKind) => LOOK_GROUPS.filter((g) => kind === "video" || !g.videoOnly);

/** Deja solo opciones que existen y sirven para ese tipo, en el orden de los grupos y sin pasar el máximo. */
export function cleanLook(ids: readonly string[], kind: LookKind): string[] {
  return groupsFor(kind).flatMap((g) => {
    const picked = [...new Set(ids)].filter((id) => byId.get(id)?.group === g);
    return picked.slice(-g.max);
  });
}

/** Marca o desmarca; en un grupo de una sola opción, la nueva reemplaza a la anterior. */
export function toggleLook(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return cleanLook([...ids, id], "video");
}

export const lookLabel = (id: string) => byId.get(id)?.label ?? id;

export const lookTexts = (ids: readonly string[], kind: LookKind) => cleanLook(ids, kind).map((id) => byId.get(id)!.text);

/** Separa un prompt en lo que escribió la persona y las opciones elegidas. */
export function splitPrompt(prompt: string): { prompt: string; look: string[] } {
  const at = prompt.lastIndexOf(PREFIX);
  if (at < 0 || (at > 0 && prompt[at - 1] !== "\n")) return { prompt, look: [] };
  const texts = prompt.slice(at + PREFIX.length).trim().replace(/\.$/, "").split(";").map((t) => t.trim());
  const look = texts.map((t) => all.find((o) => o.text === t)?.id);
  // Si alguien editó el párrafo a mano, se respeta como texto.
  if (look.some((id) => !id)) return { prompt, look: [] };
  return { prompt: prompt.slice(0, at).trimEnd(), look: look as string[] };
}

/** Agrega la dirección visual al final. Sin opciones, el prompt queda igual. */
export function composePrompt(prompt: string, ids: readonly string[], kind: LookKind): string {
  const texts = lookTexts(ids, kind);
  if (texts.length === 0) return prompt;
  const base = splitPrompt(prompt).prompt.trimEnd();
  return `${base}${base ? "\n\n" : ""}${PREFIX} ${texts.join("; ")}.`;
}
