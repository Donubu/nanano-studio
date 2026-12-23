import { accessSync } from "node:fs";
import http from "node:http";

// Lectura de los contenedores por el socket de Docker. En producción (Coolify) no está
// montado: ahí los registros se ven en Coolify.
const DOCKER_SOCKET = "/var/run/docker.sock";
const API = "/v1.43";
const TIMEOUT_MS = 10_000;

/** Lo respondido por Docker sin decodificar: los registros traen encabezados binarios. */
function dockerGet(path: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: DOCKER_SOCKET, path: API + path, method: "GET", timeout: TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        const body = Buffer.concat(chunks);
        if (res.statusCode === 200) resolve(body);
        else reject(new Error(`Docker respondió ${res.statusCode}: ${body.toString("utf-8").slice(0, 300)}`));
      });
    });
    req.on("timeout", () => req.destroy(new Error("Docker no respondió a tiempo")));
    req.on("error", reject);
    req.end();
  });
}

export interface DockerContainer {
  id: string;
  name: string;
  running: boolean;
  status: string;
}

export async function listContainers(): Promise<DockerContainer[]> {
  const list = JSON.parse((await dockerGet("/containers/json?all=true")).toString("utf-8")) as { Id: string; Names: string[]; State: string; Status: string }[];
  return list
    .map((c) => ({ id: c.Id.slice(0, 12), name: c.Names[0]?.replace(/^\//, "") || c.Id.slice(0, 12), running: c.State === "running", status: c.Status }))
    .sort((a, b) => Number(b.running) - Number(a.running) || a.name.localeCompare(b.name));
}

/**
 * Junta la salida de un contenedor. Sin TTY, Docker manda bloques con un encabezado de
 * 8 bytes (tipo, tres ceros y largo); con TTY, texto directo.
 */
export function joinLogFrames(data: Buffer): string {
  const parts: Buffer[] = [];
  let i = 0;
  while (i < data.length) {
    const framed = data.length >= i + 8 && data[i] <= 2 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 0;
    if (!framed) {
      parts.push(data.subarray(i));
      break;
    }
    const end = i + 8 + data.readUInt32BE(i + 4);
    parts.push(data.subarray(i + 8, end));
    i = end;
  }
  // Se decodifica todo junto: un acento puede quedar partido entre dos bloques.
  return Buffer.concat(parts).toString("utf-8");
}

export async function getContainerLogs(containerId: string, tail: number): Promise<string> {
  const query = `stdout=true&stderr=true&tail=${tail}&timestamps=true`;
  const text = joinLogFrames(await dockerGet(`/containers/${encodeURIComponent(containerId)}/logs?${query}`));
  // Códigos de color de la terminal.
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

export function isDockerAvailable(): boolean {
  try {
    accessSync(DOCKER_SOCKET);
    return true;
  } catch {
    return false;
  }
}
