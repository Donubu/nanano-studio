// Familia de un modelo de imagen según su slug (models.model_id). Sin
// dependencias de servidor: lo usan el chat, el modo completo, el canvas y
// las rutas.
//
// "Nano Banana" = generación de imagen nativa de Gemini por generateContent
// (varias imágenes de referencia, imageConfig con aspectRatio/imageSize).
// Antes se reconocía por "image-preview" / "flash-image" en el slug, y
// gemini-nano-banana-3 (dic 2026) no calza con ninguno: se trataba como
// Imagen 4 (una sola referencia).

export function isNanoBananaModelId(modelId: string | null | undefined): boolean {
  if (!modelId) return false;
  const id = modelId.replace(/^models\//, "");
  if (!id.startsWith("gemini-")) return false;
  return id.includes("nano-banana") || /-image(-preview)?$/.test(id) || id.includes("-image-");
}

/**
 * Nano Banana 3 responde 400 "max_output_tokens is not supported for this
 * model" (probado 2026-12-17): no se le manda maxOutputTokens.
 */
export function rejectsMaxOutputTokens(modelId: string | null | undefined): boolean {
  if (!modelId) return false;
  return /nano-banana-(3|[4-9])/.test(modelId);
}
