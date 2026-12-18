// 免费的手机本地听写：第一次用会下载约 80MB 的 Whisper 模型（之后浏览器会缓存），在手机里跑，不花钱，但比 OpenAI 慢
import type { Seg } from "./ai";

const CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1";
let pipe: Promise<any> | null = null;

export async function transcribeLocal(samples: Float32Array, onProgress?: (msg: string) => void): Promise<Seg[]> {
  if (!pipe) {
    pipe = (async () => {
      const tf: any = await import(/* @vite-ignore */ CDN);
      const device = (navigator as any).gpu ? "webgpu" : "wasm";
      const files = new Map<string, number>();
      return tf.pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
        device,
        dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
        progress_callback: (p: any) => {
          if (p.status === "progress" && p.total) {
            files.set(p.file, p.loaded / p.total);
            const avg = [...files.values()].reduce((a, b) => a + b, 0) / files.size;
            onProgress?.(`下载听写模型 ${Math.round(avg * 100)}%（只有第一次要下载）`);
          }
        },
      });
    })().catch((e) => { pipe = null; throw new Error(`本地听写模型加载失败：${String(e?.message || e).slice(0, 120)}。网络不好可以改用 OpenAI 听写`); });
  }
  const asr = await pipe;
  onProgress?.("手机正在听写（视频越长越久）");
  const out = await asr(samples, { language: "korean", task: "transcribe", return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
  const chunks: any[] = out?.chunks || [];
  return chunks
    .map((c) => ({ start: +(c.timestamp?.[0] ?? 0), end: +(c.timestamp?.[1] ?? (c.timestamp?.[0] ?? 0) + 2), text: String(c.text || "").trim() }))
    .filter((s) => s.text);
}
