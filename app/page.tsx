"use client";

import { useCallback, useEffect, useState } from "react";

type Probe = { label: string; ok: boolean; detail: string };

type UploadInfo = { bucket: string; path: string; signedUrl: string; token: string };

/** Draws noisy pixels so the JPEG is large and incompressible (~5 MB+). */
async function makeLargeScreenshot(): Promise<Blob> {
  const sizes: Array<[number, number]> = [
    [2400, 1800],
    [3000, 2200],
    [3600, 2600],
  ];

  for (const [width, height] of sizes) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d context unavailable");

    const image = ctx.createImageData(width, height);
    const pixels = image.data;
    let seed = 123456789;
    for (let i = 0; i < pixels.length; i += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      pixels[i] = seed & 0xff;
      pixels[i + 1] = (seed >> 8) & 0xff;
      pixels[i + 2] = (seed >> 16) & 0xff;
      pixels[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);

    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(40, 40, 720, 90);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText("Payment screenshot test", 64, 100);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 1),
    );
    if (blob && blob.size >= 5 * 1024 * 1024) return blob;
  }

  throw new Error("could not generate a 5 MB JPEG in this browser");
}

export default function SpikePage() {
  const [probes, setProbes] = useState<Probe[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const add = useCallback((probe: Probe) => {
    setProbes((prev) => [probe, ...prev]);
  }, []);

  const run = useCallback(
    async (label: string, fn: () => Promise<string>) => {
      setBusy(label);
      try {
        add({ label, ok: true, detail: await fn() });
      } catch (error) {
        add({
          label,
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        });
      } finally {
        setBusy(null);
      }
    },
    [add],
  );

  const getJson = useCallback(async (path: string) => {
    const response = await fetch(path, { cache: "no-store" });
    const text = await response.text();
    if (!response.ok) throw new Error(`${response.status} ${text.slice(0, 400)}`);
    return text;
  }, []);

  useEffect(() => {
    void run("health (runtime, memory, pid)", () => getJson("/api/health"));
  }, [run, getJson]);

  const uploadFiveMb = useCallback(async () => {
    const blob = await makeLargeScreenshot();
    const signedResponse = await fetch("/api/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "payment-screenshot.jpg", bytes: blob.size }),
    });
    const signedText = await signedResponse.text();
    if (!signedResponse.ok) throw new Error(`sign: ${signedText.slice(0, 400)}`);
    const signed = JSON.parse(signedText) as UploadInfo;

    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const started = performance.now();
    const upload = await fetch(`${base}/storage/v1${signed.signedUrl}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${signed.token}`,
        "Content-Type": "image/jpeg",
      },
      body: blob,
    });
    const uploadText = await upload.text();
    const uploadMs = Math.round(performance.now() - started);
    if (!upload.ok) throw new Error(`upload: ${upload.status} ${uploadText.slice(0, 400)}`);

    const verifyResponse = await fetch("/api/verify-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: signed.path }),
    });
    const verifyText = await verifyResponse.text();
    if (!verifyResponse.ok) throw new Error(`verify: ${verifyText.slice(0, 400)}`);

    return `browser generated ${(blob.size / 1048576).toFixed(2)} MB → direct PUT ${uploadMs} ms → ${verifyText}`;
  }, []);

  return (
    <main className="wrap">
      <h1>DG AURA — T0.9 deployment spike</h1>
      <p className="sub">
        Hostinger GitHub deploy checks. Throwaway app: never merged into <code>main</code>.
      </p>

      <div className="row">
        <button disabled={busy !== null} onClick={() => void run("x-forwarded-for / real IP", () => getJson("/api/ip"))}>
          Client IP
        </button>
        <button disabled={busy !== null} onClick={() => void run("runtime env vars", () => getJson("/api/env"))}>
          Env vars
        </button>
        <button disabled={busy !== null} onClick={() => void run("sharp image processing", () => getJson("/api/sharp"))}>
          sharp
        </button>
        <button disabled={busy !== null} onClick={() => void run("5 MB direct upload + sharp", uploadFiveMb)}>
          5 MB upload → sharp
        </button>
      </div>

      {probes.length === 0 ? (
        <div className="card">
          <pre>Running first check…</pre>
        </div>
      ) : null}

      {probes.map((probe, index) => (
        <div className="card" key={`${probe.label}-${index}`}>
          <div className="head">
            <span>{probe.label}</span>
            <span className={probe.ok ? "ok" : "fail"}>{probe.ok ? "OK" : "FAILED"}</span>
          </div>
          <pre>{probe.detail}</pre>
        </div>
      ))}
    </main>
  );
}
