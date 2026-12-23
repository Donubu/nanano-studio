// Genera las miniaturas de la dirección visual (public/looks/<id>.webp) con la
// misma persona en todas, para que se note solo lo que cambia cada opción.
// Uso: npx tsx --env-file=.env.local scripts/look-thumbs.ts [ids a rehacer…]
// Sin ids, genera solo las que faltan. Cuesta ~US$0,035 cada una.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { GoogleGenAI } from "@google/genai";
import { LOOK_GROUPS } from "../lib/look";

const dir = path.join(process.cwd(), "public/looks");
const model = process.env.LOOK_THUMB_MODEL || "gemini-nano-banana-3";
const ai = new GoogleGenAI({ vertexai: false, apiKey: process.env.GEMINI_API_KEY || "" });
const SUBJECT = "una mujer adulta ficticia de pelo corto oscuro con chaqueta amarilla lisa, junto a una taza de café, en la terraza de una cafetería de barrio";

// En estas el cambio no se notaba en chico al partir de la foto base: se piden
// desde cero y exageradas.
const FROM_SCRATCH: Record<string, string> = {
  contraluz: "Fotografía a contraluz extremo: el sol bajo está justo detrás de la mujer, su cara y cuerpo casi en silueta oscura y un borde de luz dorada brillante en el pelo y los hombros.",
  "sol-directo": "Sol de mediodía muy duro: sombras negras y definidas de un toldo de listones cruzan la cara y la chaqueta de la mujer, altísimo contraste.",
  holandes: "Cámara girada 25 grados: el horizonte, la mesa y los edificios aparecen fuertemente inclinados en diagonal.",
  macro: "Macrofotografía extrema de la superficie del café: burbujas de la espuma y el borde de la taza llenan todo el cuadro, foco de milímetros.",
  "ojo-de-pez": "Lente ojo de pez circular de 8 mm muy cerca de la mujer: la calle y los edificios se curvan como una esfera, cara al centro abultada.",
  estudio: "Retrato en estudio fotográfico con fondo liso gris claro, luz suave y pareja de softbox grande, casi sin sombras. Sin cafetería.",
  anamorfico: "Fotograma nocturno con lente anamórfico: destello horizontal azul que cruza todo el cuadro y luces de la calle desenfocadas en óvalos verticales grandes.",
  teleobjetivo: "Teleobjetivo de 400 mm: la mujer camina entre la gente y los edificios del fondo se ven enormes, apilados y pegados detrás de ella.",
  claroscuro: "Claroscuro barroco: fondo negro, una sola luz lateral ilumina media cara y parte de la chaqueta, el resto en sombra total.",
  nublado: "Día muy nublado y gris: cielo blanco, colores apagados y fríos, ninguna sombra, suelo húmedo.",
  publicitario: "Fotografía publicitaria muy pulida: fondo de color celeste liso y saturado, la mujer sonríe a cámara mostrando la taza, iluminación perfecta y colores limpios.",
  cine: "Fotograma de película de suspenso al anochecer, tonos verde azulado y naranja, bandas negras arriba y abajo, la mujer mira fuera de cuadro.",
  documental: "Fotografía documental espontánea: la mujer ríe a carcajadas conversando con alguien, movida y mal encuadrada, luz natural corriente.",
  analogico: "Foto análoga de los años 70 en película de 35 mm: grano muy visible, negros lavados, tono anaranjado y una fuga de luz roja en el borde.",
  "animacion-3d": "Personaje de animación 3D estilizada, ojos grandes y formas redondeadas, material suave como plastilina, colores vivos. No es una fotografía.",
  ilustracion: "Ilustración vectorial plana: pocas formas geométricas, colores sólidos amarillo, verde y crema, sin sombras ni degradados. No es una fotografía.",
  acuarela: "Pintura en acuarela muy suelta sobre papel blanco: manchas, goteos y bordes sin pintar. No es una fotografía.",
  niebla: "Niebla muy espesa: la calle desaparece en blanco a pocos metros detrás de la mujer.",
  lluvia: "Lluvia torrencial: gotas grandes visibles cayendo, mesa y calle empapadas con reflejos, la mujer con el pelo mojado.",
  particulas: "Interior oscuro con un rayo de sol lateral lleno de partículas de polvo brillantes flotando alrededor de la mujer.",
  destello: "El sol entra directo al lente: gran destello con círculos y rayos de colores que cruza el cuadro por encima de la mujer.",
  confeti: "Mucho confeti de colores cayendo por todo el cuadro, delante y detrás de la mujer, que celebra con los brazos en alto.",
  reflejos: "La mujer vista desde afuera a través del ventanal de la cafetería: reflejos marcados de la calle, autos y árboles superpuestos sobre ella.",
  retrato: "Retrato de 85 mm a f/1.2: cara y hombros nítidos, el fondo totalmente disuelto en círculos de luz cremosos.",
};

async function make(id: string, prompt: string, base?: Buffer): Promise<Buffer> {
  const parts = [...(base ? [{ inlineData: { mimeType: "image/webp", data: base.toString("base64") } }] : []), { text: prompt }];
  const res = await ai.models.generateContent({
    model, contents: [{ role: "user", parts }],
    config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3", imageSize: "1K" } },
  });
  const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Error(`${id}: sin imagen (${res.candidates?.[0]?.finishReason})`);
  return Buffer.from(data, "base64");
}

async function main() {
  fs.mkdirSync(dir, { recursive: true });
  const baseFile = path.join(dir, "base.webp");
  if (!fs.existsSync(baseFile)) {
    const raw = await make("base", `Fotografía de ${SUBJECT}. Plano medio, día claro. Sin texto ni logos.`);
    await sharp(raw).resize(640, 480).webp({ quality: 80 }).toFile(baseFile);
  }
  const base = fs.readFileSync(baseFile);
  const redo = process.argv.slice(2);
  const todo = LOOK_GROUPS.filter((g) => !g.videoOnly)
    .flatMap((g) => g.options.map((o) => ({ ...o, group: g.label })))
    .filter((o) => (redo.length ? redo.includes(o.id) : !fs.existsSync(path.join(dir, `${o.id}.webp`))));
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < todo.length) {
      const o = todo[next++];
      try {
        const own = FROM_SCRATCH[o.id];
        const raw = own ? await make(o.id, `${own} La protagonista es ${SUBJECT}. Sin texto, logos ni marcos.`) : await make(o.id, `Vuelve a fotografiar esta escena (misma mujer, ropa y lugar) cambiando claramente solo esto: ${o.group.toLowerCase()} — ${o.text}. Debe notarse a simple vista en una miniatura. Sin texto, logos ni marcos.`, base);
        await sharp(raw).resize(384, 288).webp({ quality: 76 }).toFile(path.join(dir, `${o.id}.webp`));
        console.log("ok", o.id);
      } catch (e) {
        console.log("error", o.id, (e as Error).message.slice(0, 200));
      }
    }
  }));
}
main();
