import dotenv from "dotenv";
import path from "path";

// Load .env.local for local development (no-op if file doesn't exist)
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

// Increase undici headers timeout for long-running API calls (4K images ~8 min)
// Node.js default is 300s which causes UND_ERR_HEADERS_TIMEOUT on 4K images
// eslint-disable-next-line @typescript-eslint/no-require-imports
try { const u = require("undici"); u.setGlobalDispatcher(new u.Agent({ headersTimeout: 600000, bodyTimeout: 600000, connectTimeout: 30000 })); } catch { /* undici not available */ }

import { Worker, Job } from "bullmq";
import Redis from "ioredis";
import mysql from "mysql2/promise";
import { STREAM_QUEUE_NAME, StreamJobData, StreamJobEvent, IMAGEN_QUEUE_NAME, ImagenJobData, ImagenJobEvent, jobChannel } from "@/lib/queue";
import { sendMessageStream, sendMessage, ChatMessage, GeneratedImage, GroundingData, generateConversationTitle, Labels, GenerationSettings } from "@/lib/google-ai";
import { generateImagen, ImagenAspectRatio, ImagenResolution, Labels as ImagenLabels } from "@/lib/google-ai-imagen";
import { generateXaiImage, XaiImageAspectRatio, XaiImageResolution } from "@/lib/xai-image";
import { generateKlingImage, KlingImageConfig } from "@/lib/kling-image";
import { uploadToS3, generateFileName } from "@/lib/s3";
import { calculateEstimatedCost } from "@/lib/cost-calculator";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import { createLogger, classifyError } from "@/lib/logger";
import { startGcpCosts } from "./gcp-costs";

// ============================================
// CONFIG
// ============================================

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 3;

// Redis options for pub/sub connections inside jobs
const REDIS_PUB_OPTIONS = {
  keepAlive: 30000,
  connectTimeout: 30000,
  retryStrategy(times: number) { return Math.min(times * 500, 15000); },
};
import os from "os";
const WORKER_NAME = process.env.WORKER_NAME || os.hostname() || `worker-${process.pid}`;
const log = createLogger({ worker: WORKER_NAME });

// ============================================
// DB POOL (independent from Next.js)
// ============================================

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 50,
  timezone: "-03:00",
  dateStrings: true,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 10000,
});

pool.on("connection", (connection) => {
  connection.query("SET time_zone = 'America/Santiago'");
});

// ============================================
// HELPERS
// ============================================

async function saveGeneratedImage(image: GeneratedImage, conversationId: string): Promise<{ url: string; fileSize: number }> {
  const extension = image.mimeType.split("/")[1] || "png";
  const fileName = generateFileName(conversationId, extension);
  const buffer = Buffer.from(image.data, "base64");
  const result = await uploadToS3(buffer, fileName, image.mimeType, "generated");
  return { url: result.url, fileSize: result.fileSize };
}

// ============================================
// JOB PROCESSOR
// ============================================

async function processStreamJob(job: Job<StreamJobData>): Promise<void> {
  const { data } = job;
  const pubRedis = new Redis(REDIS_URL, REDIS_PUB_OPTIONS);
  const channel = jobChannel(job.id!);

  const publish = (event: StreamJobEvent) => {
    pubRedis.publish(channel, JSON.stringify(event));
  };

  const jobLog = log.child({ jobId: job.id, queue: "stream", conversationId: data.conversationId });
  const timer = jobLog.time("stream_job_completed");

  jobLog.info("stream_job_start", {
    model: data.modelId,
    backend: data.backend || "default",
    generationType: data.generationType,
    qualityTier: data.qualityTier,
    user: data.labels?.user_name,
    project: data.labels?.project_name,
    messageCount: data.messages.length,
    promptLength: data.content.length,
    googleSearch: !!data.settings.googleSearchEnabled,
    imageSearch: !!data.settings.googleImageSearchEnabled,
    thinkingLevel: data.settings.thinkingLevel || "none",
  });

  // Store worker name in job data so dashboard can show which worker handles it
  await job.updateData({ ...data, workerName: WORKER_NAME });

  try {
    const messagesToSend: ChatMessage[] = data.messages.map((m) => ({
      role: m.role as "user" | "model",
      content: m.content,
      imageUrl: m.imageUrl,
      imageMimeType: m.imageMimeType,
      files: m.files?.map((f) => ({
        dataUrl: f.dataUrl,
        mimeType: f.mimeType,
        name: f.name,
        type: f.type as "image" | "document" | "audio",
        sourceUrl: f.sourceUrl,
      })),
    }));

    const labels: Labels = data.labels;

    interface SavedImage {
      url: string;
      fileSize: number;
      mimeType: string;
    }
    let savedImages: SavedImage[] = [];
    let imageUploadPromises: Promise<void>[] = [];
    let groundingData: GroundingData | null = null;
    let fullResponse = "";
    let fullThought = "";

    // Non-streaming path (image search or image generation)
    if (data.settings.googleImageSearchEnabled) {
      const result = await sendMessage(
        data.modelId,
        messagesToSend,
        data.systemInstruction || null,
        data.settings as GenerationSettings,
        labels,
        data.backend
      );

      fullResponse = result.text;
      groundingData = result.groundingData || null;

      if (result.text) {
        publish({ type: "chunk", text: result.text });
      }

      if (groundingData) {
        publish({
          type: "grounding",
          sources: groundingData.sources,
          searchEntryPointHtml: groundingData.searchEntryPointHtml,
          webSearchQueries: groundingData.webSearchQueries,
          imageSearchQueries: groundingData.imageSearchQueries,
        });
      }

      for (const img of result.images) {
        try {
          const saved = await saveGeneratedImage(img, data.conversationId);
          savedImages.push({ url: saved.url, fileSize: saved.fileSize, mimeType: img.mimeType });
          publish({ type: "image", imageUrl: saved.url, mimeType: img.mimeType, imageIndex: savedImages.length - 1 });
        } catch (err) {
          jobLog.error("image_save_failed", { error: err instanceof Error ? err.message : String(err) });
        }
      }

      await saveResultsToDB(data, fullResponse, result.tokenCount, savedImages, groundingData, publish, null);
      return;
    }

    // Streaming path — wrap in a promise so we wait for onComplete/onError before returning
    await new Promise<void>((resolveJob, rejectJob) => {
      sendMessageStream(
        data.modelId,
        messagesToSend,
        data.systemInstruction || null,
        data.settings as GenerationSettings,
        {
          onChunk: (text) => {
            fullResponse += text;
            publish({ type: "chunk", text });
          },
          ...(data.settings.includeThoughts && data.settings.thinkingLevel && data.settings.thinkingLevel !== "none" && {
            onThought: (text: string) => {
              fullThought += text;
              publish({ type: "thought", text });
            },
          }),
          onRetry: (info) => {
            fullResponse = "";
            fullThought = "";
            savedImages = [];
            imageUploadPromises = [];
            groundingData = null;
            publish({
              type: "retry",
              attempt: info.attempt,
              maxAttempts: info.maxAttempts,
              delaySeconds: Math.round(info.delayMs / 1000),
              error: info.error.substring(0, 200),
            });
          },
          onGrounding: (gData: GroundingData) => {
            groundingData = gData;
            publish({
              type: "grounding",
              sources: gData.sources,
              searchEntryPointHtml: gData.searchEntryPointHtml,
              webSearchQueries: gData.webSearchQueries,
              imageSearchQueries: gData.imageSearchQueries,
            });
          },
          onImage: async (image: GeneratedImage) => {
            const imageIndex = imageUploadPromises.length;
            const uploadPromise = (async () => {
              try {
                const saved = await saveGeneratedImage(image, data.conversationId);
                savedImages[imageIndex] = { url: saved.url, fileSize: saved.fileSize, mimeType: image.mimeType };
                publish({ type: "image", imageUrl: saved.url, mimeType: image.mimeType, imageIndex });
              } catch (err) {
                jobLog.error("image_save_failed", { imageIndex, error: err instanceof Error ? err.message : String(err) });
              }
            })();
            imageUploadPromises.push(uploadPromise);
          },
          onComplete: async (text, tokenCount, images) => {
            try {
              if (imageUploadPromises.length > 0) {
                await Promise.all(imageUploadPromises);
              }

              // Fallback: images arrived in onComplete instead of onImage
              if (imageUploadPromises.length === 0 && images && images.length > 0) {
                for (const img of images) {
                  try {
                    const saved = await saveGeneratedImage(img, data.conversationId);
                    savedImages.push({ url: saved.url, fileSize: saved.fileSize, mimeType: img.mimeType });
                  } catch (err) {
                    jobLog.error("image_save_failed", { error: err instanceof Error ? err.message : String(err) });
                  }
                }
              }

              await saveResultsToDB(data, text, tokenCount, savedImages, groundingData, publish, fullThought || null);
              resolveJob();
            } catch (err) {
              rejectJob(err);
            }
          },
          onError: async (error) => {
            const classified = classifyError(error);
            jobLog.error("stream_generation_error", { errorCategory: classified.category, retryable: classified.retryable, errorMessage: error.message });
            const errorMessage = `Error al generar respuesta: ${error.message}`;
            try {
              const [modelResult] = await pool.execute<ResultSetHeader>(
                `INSERT INTO messages (conversation_id, role, content_type, model_id, content, user_id) VALUES (?, 'model', 'error', ?, ?, ?)`,
                [data.conversationId, data.modelDbId || null, errorMessage, data.userId]
              );
              if (!data.skipUserMessage && data.userMessageId) {
                await pool.execute(`UPDATE messages SET ignore_in_context = 1 WHERE id = ?`, [data.userMessageId]);
              }
              publish({ type: "error", message: error.message, id: modelResult.insertId });
            } catch (dbErr) {
              jobLog.error("stream_db_error_save_failed", { dbError: dbErr instanceof Error ? dbErr.message : String(dbErr) });
              publish({ type: "error", message: error.message });
            }
            rejectJob(error);
          },
        },
        labels,
        undefined, // no abort signal in worker
        data.backend
      ).catch(rejectJob);
    });
  } catch (error) {
    const classified = classifyError(error);
    jobLog.error("stream_job_failed", { errorCategory: classified.category, retryable: classified.retryable, errorMessage: error instanceof Error ? error.message : "Error desconocido" });
    const errorMessage = error instanceof Error ? error.message : "Error desconocido";
    // Try to save error and notify client (may already be done by onError)
    try {
      publish({ type: "error", message: errorMessage });
    } catch {
      // pubRedis might already be disconnected, ignore
    }
    // Re-throw so BullMQ marks job as failed
    throw error;
  } finally {
    pubRedis.disconnect();
  }
}

// ============================================
// SAVE RESULTS TO DB
// ============================================

async function saveResultsToDB(
  data: StreamJobData,
  text: string,
  tokenCount: { input: number; output: number },
  savedImages: Array<{ url: string; fileSize: number; mimeType: string }>,
  groundingData: GroundingData | null,
  publish: (event: StreamJobEvent) => void,
  thought?: string | null
): Promise<void> {
  const validImages = savedImages.filter((img) => img.url);
  const hasImages = validImages.length > 0;
  const hasText = !!text;
  const imageAspectRatioToSave = hasImages ? (data.effectiveImageAspectRatio || null) : null;
  const imageSizeToSave = hasImages ? (data.effectiveImageSize || null) : null;

  let totalEstimatedCost = 0;
  let modelMessageId = 0;
  const imageMessages: Array<{ id: number; imageUrl: string }> = [];

  // Save text message
  if (hasText) {
    const textCost = calculateEstimatedCost(data.effectiveCosts, {
      tokensInput: tokenCount.input,
      tokensOutput: tokenCount.output,
      imageGenerated: false,
      imageSize: null,
      videoSeconds: null,
    });
    totalEstimatedCost += textCost;
    const [modelResult] = await pool.execute<ResultSetHeader>(
      `INSERT INTO messages (conversation_id, role, content_type, quality_tier, model_id, content, thought, tokens_input, tokens_output, estimated_cost, grounding_data, user_id)
       VALUES (?, 'model', 'text', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.conversationId, data.qualityTier, data.modelDbId || null, text, thought || null, tokenCount.input, tokenCount.output, textCost, groundingData ? JSON.stringify(groundingData) : null, data.userId]
    );
    modelMessageId = modelResult.insertId;
  }

  // Save each image as separate message
  for (let i = 0; i < validImages.length; i++) {
    const img = validImages[i];
    const isFirstMessage = !hasText && i === 0;
    const imageCost = calculateEstimatedCost(data.effectiveCosts, {
      tokensInput: isFirstMessage ? tokenCount.input : 0,
      tokensOutput: isFirstMessage ? tokenCount.output : 0,
      imageGenerated: true,
      imageSize: imageSizeToSave,
      videoSeconds: null,
    });
    totalEstimatedCost += imageCost;
    const [imgResult] = await pool.execute<ResultSetHeader>(
      `INSERT INTO messages (conversation_id, role, content_type, quality_tier, model_id, content, image_url, image_mime_type, image_file_size, image_aspect_ratio, image_size, tokens_input, tokens_output, estimated_cost, user_id)
       VALUES (?, 'model', 'image', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.conversationId, data.qualityTier, data.modelDbId || null, img.url, img.mimeType, img.fileSize, imageAspectRatioToSave, imageSizeToSave,
        isFirstMessage ? tokenCount.input : 0, isFirstMessage ? tokenCount.output : 0, imageCost, data.userId]
    );
    imageMessages.push({ id: imgResult.insertId, imageUrl: img.url });
    if (isFirstMessage) modelMessageId = imgResult.insertId;
  }

  // Empty response fallback
  if (!hasText && validImages.length === 0) {
    const textCost = calculateEstimatedCost(data.effectiveCosts, {
      tokensInput: tokenCount.input,
      tokensOutput: tokenCount.output,
      imageGenerated: false,
      imageSize: null,
      videoSeconds: null,
    });
    totalEstimatedCost += textCost;
    const [modelResult] = await pool.execute<ResultSetHeader>(
      `INSERT INTO messages (conversation_id, role, content_type, quality_tier, model_id, content, tokens_input, tokens_output, estimated_cost, user_id)
       VALUES (?, 'model', 'text', ?, ?, '', ?, ?, ?, ?)`,
      [data.conversationId, data.qualityTier, data.modelDbId || null, tokenCount.input, tokenCount.output, textCost, data.userId]
    );
    modelMessageId = modelResult.insertId;
  }

  // Update conversation totals
  await pool.execute(
    `UPDATE conversations SET total_tokens_input = total_tokens_input + ?, total_tokens_output = total_tokens_output + ?, total_estimated_cost = total_estimated_cost + ? WHERE id = ?`,
    [tokenCount.input, tokenCount.output, totalEstimatedCost, data.conversationId]
  );

  const [totalsResult] = await pool.execute<RowDataPacket[]>(
    `SELECT total_tokens_input, total_tokens_output, total_estimated_cost FROM conversations WHERE id = ?`,
    [data.conversationId]
  );

  // Mark studio text generations for gallery filtering (ignore_in_context = 2)
  if (data.isStudioText && modelMessageId) {
    await pool.execute(`UPDATE messages SET ignore_in_context = 2 WHERE id = ?`, [modelMessageId]);
  }

  // Generate title before completing (so the SSE connection is still open)
  if (data.needsTitle && !data.skipUserMessage) {
    try {
      const title = await generateConversationTitle(data.content, data.labels);
      await pool.execute("UPDATE conversations SET title = ? WHERE id = ?", [title, data.conversationId]);
      publish({ type: "title", title });
    } catch (err) {
      // title generation is non-critical, don't fail the job
    }
  }

  // Publish complete event
  publish({
    type: "complete",
    id: modelMessageId,
    tokens: tokenCount,
    totalTokens: {
      input: totalsResult[0]?.total_tokens_input || 0,
      output: totalsResult[0]?.total_tokens_output || 0,
    },
    estimatedCost: totalEstimatedCost,
    totalCost: Number(totalsResult[0]?.total_estimated_cost) || 0,
    imageUrl: validImages.length === 1 ? validImages[0].url : null,
    imageMessages: imageMessages.length > 0 ? imageMessages : undefined,
  });
}

// ============================================
// IMAGEN JOB PROCESSOR
// ============================================

async function processImagenJob(job: Job<ImagenJobData>): Promise<void> {
  const { data } = job;
  const pubRedis = new Redis(REDIS_URL, REDIS_PUB_OPTIONS);
  const channel = jobChannel(job.id!);

  const publish = (event: ImagenJobEvent) => {
    pubRedis.publish(channel, JSON.stringify(event));
  };

  const jobLog = log.child({ jobId: job.id, queue: "imagen", conversationId: data.conversationId });
  const timer = jobLog.time("imagen_job_completed");

  jobLog.info("imagen_job_start", {
    model: data.modelId,
    backend: data.backend || "default",
    resolution: data.resolution,
    aspectRatio: data.aspectRatio,
    numberOfImages: data.numberOfImages,
    user: data.labels?.user_name,
    project: data.labels?.project_name,
    promptLength: data.content.length,
  });

  await job.updateData({ ...data, workerName: WORKER_NAME });

  try {
    const labels: ImagenLabels = data.labels;

    const onProgress = (progress: { status: string; message: string }) => {
      const retryMatch = progress.message.match(/Reintentando \((\d+)\/(\d+)\).*?(\d+)s/);
      if (retryMatch) {
        publish({
          type: "retry",
          attempt: parseInt(retryMatch[1]),
          maxAttempts: parseInt(retryMatch[2]),
          delaySeconds: parseInt(retryMatch[3]),
        });
      }
    };

    // Generate images using the appropriate provider
    let generatedImages: Array<{ data: Buffer; mimeType: string; seed?: number }>;

    if (data.backend === "kling" || data.modelId.includes("kling-omni-image")) {
      // Kling Omni Image
      const klingResults = await generateKlingImage(
        data.modelId,
        data.content,
        {
          aspectRatio: data.aspectRatio as KlingImageConfig["aspectRatio"],
          resolution: (data.resolution?.toLowerCase() || "1k") as KlingImageConfig["resolution"],
          numberOfImages: data.numberOfImages,
        },
        onProgress,
      );
      generatedImages = klingResults;
    } else if (data.backend === "xai") {
      // xAI Grok Imagine Image
      const xaiResults = await generateXaiImage(
        data.modelId,
        data.content,
        {
          aspectRatio: data.aspectRatio as XaiImageAspectRatio,
          resolution: (data.resolution?.toLowerCase() || "1k") as XaiImageResolution,
          numberOfImages: data.numberOfImages,
          imageUrls: data.referenceImageUrls || undefined,
        },
        onProgress,
      );
      generatedImages = xaiResults;
    } else {
      // Google Imagen 4
      const imagenResults = await generateImagen(
        data.modelId,
        data.content,
        {
          aspectRatio: data.aspectRatio as ImagenAspectRatio,
          resolution: data.resolution as ImagenResolution,
          negativePrompt: data.negativePrompt,
          numberOfImages: data.numberOfImages,
          seed: data.seed,
        },
        onProgress,
        labels,
        data.backend
      );
      generatedImages = imagenResults;
    }

    if (generatedImages.length === 0) {
      throw new Error("No se genero ninguna imagen");
    }

    const costPerImage = calculateEstimatedCost(
      {
        cost_input_per_million: 0,
        cost_output_per_million: 0,
        cost_image_1k: data.costImage1k,
        cost_image_2k: data.costImage2k,
        cost_image_4k: data.costImage4k,
        cost_video_per_second: 0,
      },
      {
        tokensInput: 0,
        tokensOutput: 0,
        imageGenerated: true,
        imageSize: data.resolution,
        videoSeconds: 0,
      }
    );

    const imageMessages: Array<{ id: number; imageUrl: string }> = [];
    let totalCost = 0;

    for (let i = 0; i < generatedImages.length; i++) {
      const generatedImage = generatedImages[i];

      const extension = generatedImage.mimeType.split("/")[1] || "png";
      const fileName = generateFileName(data.conversationId, extension);
      const uploadResult = await uploadToS3(
        generatedImage.data,
        fileName,
        generatedImage.mimeType,
        "generated"
      );

      await pool.execute(
        `UPDATE messages SET status = 'completed', generation_seed = ?, image_url = ?, image_mime_type = ?, estimated_cost = ? WHERE id = ?`,
        [
          generatedImage.seed ?? null,
          uploadResult.url,
          generatedImage.mimeType,
          costPerImage,
          data.placeholderIds[i],
        ]
      );

      totalCost += costPerImage;
      imageMessages.push({ id: data.placeholderIds[i], imageUrl: uploadResult.url });

      publish({
        type: "image",
        imageUrl: uploadResult.url,
        mimeType: generatedImage.mimeType,
        seed: generatedImage.seed,
        estimatedCost: costPerImage,
        imageIndex: i,
      });
    }

    await pool.execute(
      `UPDATE conversations SET total_estimated_cost = total_estimated_cost + ? WHERE id = ?`,
      [totalCost, data.conversationId]
    );

    // Generate title before completing
    if (data.needsTitle) {
      try {
        const title = await generateConversationTitle(data.content, data.labels);
        await pool.execute("UPDATE conversations SET title = ? WHERE id = ?", [title, data.conversationId]);
        publish({ type: "title", title });
      } catch {
        // title generation is non-critical
      }
    }

    timer.end({ images: generatedImages.length, totalCost });

    publish({
      type: "complete",
      id: imageMessages[0].id,
      imageUrl: imageMessages[0].imageUrl,
      seed: generatedImages[0].seed,
      estimatedCost: totalCost,
      imageMessages,
    });

  } catch (error) {
    const classified = classifyError(error);
    jobLog.error("imagen_job_failed", { errorCategory: classified.category, retryable: classified.retryable, errorMessage: error instanceof Error ? error.message : "Error desconocido" });
    const errorMessage = error instanceof Error ? error.message : "Error desconocido";

    try {
      const placeholders = data.placeholderIds.map(() => '?').join(',');
      await pool.execute(
        `UPDATE messages SET status = 'error', content = ? WHERE id IN (${placeholders}) AND status = 'generating'`,
        [`Error generando imagen: ${errorMessage}`, ...data.placeholderIds]
      );
      publish({ type: "error", message: errorMessage, id: data.placeholderIds[0] });
    } catch (dbErr) {
      jobLog.error("imagen_db_error_save_failed", { dbError: dbErr instanceof Error ? dbErr.message : String(dbErr) });
      publish({ type: "error", message: errorMessage });
    }

    throw error;
  } finally {
    pubRedis.disconnect();
  }
}

// ============================================
// START WORKER
// ============================================

log.info("worker_starting", { concurrency: CONCURRENCY, redis: REDIS_URL });

const worker = new Worker<StreamJobData>(
  STREAM_QUEUE_NAME,
  processStreamJob,
  {
    connection: new Redis(REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      keepAlive: 30000,
      connectTimeout: 30000,
      retryStrategy(times: number) { return Math.min(times * 500, 15000); },
    }) as never,
    concurrency: CONCURRENCY,
    lockDuration: 120000,      // 2 min lock (default 30s too short for long generations)
    lockRenewTime: 30000,      // Renew lock every 30s (default is lockDuration/2)
    stalledInterval: 120000,   // Check stalled jobs every 2 min
  }
);

worker.on("completed", async (job) => {
  log.info("stream_job_completed", { jobId: job.id });
  // Strip heavy data (base64 images in messages) to free Redis memory
  try {
    await job.updateData({
      modelId: job.data.modelId,
      conversationId: job.data.conversationId,
      generationType: job.data.generationType,
      labels: job.data.labels,
      workerName: job.data.workerName,
      effectiveCosts: job.data.effectiveCosts,
      messages: [],
      content: "",
      needsTitle: false,
    } as unknown as StreamJobData);
  } catch { /* non-critical */ }
});

worker.on("failed", (job, err) => {
  const classified = classifyError(err);
  log.error("stream_job_failed_final", { jobId: job?.id, errorCategory: classified.category, errorMessage: err.message });
});

worker.on("error", (err) => {
  log.error("stream_worker_error", { errorMessage: err.message });
});

// Imagen worker (same process, separate queue)
const imagenWorker = new Worker<ImagenJobData>(
  IMAGEN_QUEUE_NAME,
  processImagenJob,
  {
    connection: new Redis(REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      keepAlive: 30000,
      connectTimeout: 30000,
      retryStrategy(times: number) { return Math.min(times * 500, 15000); },
    }) as never,
    concurrency: CONCURRENCY,
    lockDuration: 300000,      // 5 min lock (4K images can take several minutes)
    lockRenewTime: 60000,      // Renew lock every 60s
    stalledInterval: 300000,   // Check stalled jobs every 5 min
  }
);

imagenWorker.on("completed", async (job) => {
  log.info("imagen_job_completed", { jobId: job.id });
  // Strip heavy data (base64 reference images) to free Redis memory
  try {
    await job.updateData({
      modelId: job.data.modelId,
      conversationId: job.data.conversationId,
      labels: job.data.labels,
      workerName: job.data.workerName,
    } as unknown as ImagenJobData);
  } catch { /* non-critical */ }
});

imagenWorker.on("failed", (job, err) => {
  const classified = classifyError(err);
  log.error("imagen_job_failed_final", { jobId: job?.id, errorCategory: classified.category, errorMessage: err.message });
});

imagenWorker.on("error", (err) => {
  log.error("imagen_worker_error", { errorMessage: err.message });
});

const stopGcpCosts = startGcpCosts(log);

log.info("worker_ready", { queues: ["stream", "imagen"] });

// Graceful shutdown
process.on("SIGTERM", async () => {
  log.info("worker_shutdown", { signal: "SIGTERM" });
  await worker.close();
  await imagenWorker.close();
  await stopGcpCosts();
  await pool.end();
  process.exit(0);
});

process.on("SIGINT", async () => {
  log.info("worker_shutdown", { signal: "SIGINT" });
  await worker.close();
  await imagenWorker.close();
  await stopGcpCosts();
  await pool.end();
  process.exit(0);
});
