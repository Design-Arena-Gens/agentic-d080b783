"use client";

import { ChangeEvent, useCallback, useMemo, useRef, useState } from "react";
import styles from "./page.module.css";

type VideoMeta = {
  duration: number;
  size: number;
  mimeType: string;
};

const DURATION_SECONDS = 4;
const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1080;

export default function Page() {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoMeta | null>(null);
  const [status, setStatus] = useState<string>("Drop in a single image to get started.");
  const [isGenerating, setIsGenerating] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  const handleFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      setStatus("Please upload a valid image file (png, jpg, webp...).");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setImageSrc(reader.result as string);
      setVideoUrl(null);
      setVideoMeta(null);
      setStatus("Image locked in. Ready when you are!");
    };
    reader.onerror = () => {
      setStatus("Could not read that file. Try again with a different image.");
    };
    reader.readAsDataURL(file);
  }, []);

  const ensureCanvas = useCallback(() => {
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
      canvasRef.current.width = WIDTH;
      canvasRef.current.height = HEIGHT;
    }
    return canvasRef.current;
  }, []);

  const getSupportedMimeType = useCallback(() => {
    const candidates = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];

    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }

    return "video/webm";
  }, []);

  const startRecording = useCallback(() => {
    const canvas = ensureCanvas();
    const stream = canvas.captureStream(FPS);
    const mimeType = getSupportedMimeType();
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];

    const promise = new Promise<{ blob: Blob; mimeType: string }>((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = (event: Event) => {
        const error = (event as unknown as { error?: DOMException }).error;
        reject(
          error ?? new DOMException("Recording failed due to an unknown MediaRecorder error.")
        );
      };

      recorder.onstop = () => {
        try {
          const blob = new Blob(chunks, { type: mimeType });
          resolve({ blob, mimeType });
        } catch (error) {
          reject(error);
        }
      };

      recorder.start();
    });

    return {
      promise,
      stop: () => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }
    };
  }, [ensureCanvas, getSupportedMimeType]);

  const animateFrames = useCallback(
    (img: HTMLImageElement, onComplete: () => void) => {
      const canvas = ensureCanvas();
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas context unavailable.");
      }

      const aspect = img.width / img.height;
      let drawWidth = WIDTH;
      let drawHeight = WIDTH / aspect;

      if (drawHeight < HEIGHT) {
        drawHeight = HEIGHT;
        drawWidth = HEIGHT * aspect;
      }

      const startTime = performance.now();
      const maxScale = 1.12;

      return new Promise<void>((resolve) => {
        const render = () => {
          const now = performance.now();
          const progress = Math.min((now - startTime) / (DURATION_SECONDS * 1000), 1);
          const scale = 1 + (maxScale - 1) * progress;
          const xOffset = Math.sin(progress * Math.PI) * 24;
          const yOffset = Math.cos(progress * Math.PI) * 18;

          ctx.clearRect(0, 0, WIDTH, HEIGHT);
          ctx.save();
          ctx.translate(WIDTH / 2 + xOffset, HEIGHT / 2 + yOffset);
          ctx.scale(scale, scale);
          ctx.drawImage(
            img,
            -drawWidth / 2,
            -drawHeight / 2,
            drawWidth,
            drawHeight
          );
          ctx.restore();

          if (progress < 1) {
            requestAnimationFrame(render);
            return;
          }

          onComplete();
          setTimeout(() => resolve(), 120);
        };

        requestAnimationFrame(render);
      });
    },
    [ensureCanvas]
  );

  const handleGenerate = useCallback(async () => {
    if (!imageSrc) {
      setStatus("Choose an image before generating a video.");
      return;
    }

    if (!imageRef.current) {
      imageRef.current = new Image();
    }

    setIsGenerating(true);
    setStatus("Synthesizing frames and recording...");

    const img = imageRef.current;

    const recording = startRecording();

    const loadImage = () =>
      new Promise<void>((resolve, reject) => {
        if (!img) {
          reject(new Error("Image element missing."));
          return;
        }

        const finalize = () => {
          img.onload = null;
          img.onerror = null;
        };

        if (img.src === imageSrc && img.complete && img.naturalWidth > 0) {
          resolve();
          return;
        }

        img.onload = () => {
          finalize();
          resolve();
        };
        img.onerror = () => {
          finalize();
          reject(new Error("Could not load image."));
        };
        img.src = imageSrc;
      });

    try {
      await loadImage();
      await animateFrames(img, recording.stop);
      const { blob, mimeType } = await recording.promise;
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
      setVideoMeta({
        mimeType,
        duration: DURATION_SECONDS,
        size: blob.size
      });
      setStatus("Done! Preview your video or download it below.");
    } catch (error) {
      console.error(error);
      setStatus("Something went wrong while generating the video. Try another image.");
      setVideoUrl(null);
      setVideoMeta(null);
    } finally {
      setIsGenerating(false);
    }
  }, [animateFrames, imageSrc, startRecording]);

  const formatSize = useCallback((bytes: number) => {
    if (bytes < 1024) return `${bytes.toFixed(0)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }, []);

  const disableButton = useMemo(() => !imageSrc || isGenerating, [imageSrc, isGenerating]);

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <h1 className={styles.headline}>Convert images into looping cinematic motion.</h1>
        <p className={styles.subheading}>
          Upload any still frame and generate a smooth parallax zoom video in seconds. Entirely client-side—
          your media never leaves the browser.
        </p>
      </section>

      <section className={styles.grid}>
        <div className={styles.card}>
          <div className={styles.upload}>
            <strong>Drop image here</strong>
            <span>PNG, JPG, or WebP – max 25 MB.</span>
            <label htmlFor="file-input">Select image</label>
            <input id="file-input" type="file" accept="image/*" onChange={handleFileChange} />
            {imageSrc && <img className={styles.thumb} src={imageSrc} alt="Preview" />}
          </div>

          <div className={styles.actions}>
            <button
              className={styles.primary}
              onClick={handleGenerate}
              disabled={disableButton}
            >
              {isGenerating ? "Rendering..." : "Convert to video"}
            </button>
            {videoUrl && (
              <a
                className={styles.secondary}
                href={videoUrl}
                download="image-to-video.webm"
              >
                Download WebM
              </a>
            )}
          </div>

          <p className={styles.status}>{status}</p>
        </div>

        <div className={styles.card}>
          <div className={styles.videoContainer}>
            <div className={styles.videoWrapper}>
              {videoUrl ? (
                <video src={videoUrl} controls loop playsInline />
              ) : (
                <span>Preview will appear after conversion.</span>
              )}
            </div>
            {videoMeta && (
              <div className={styles.meta}>
                <span>
                  <strong>Duration:</strong> {videoMeta.duration.toFixed(1)}s
                </span>
                <span>
                  <strong>Codec:</strong> {videoMeta.mimeType}
                </span>
                <span>
                  <strong>Size:</strong> {formatSize(videoMeta.size)}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} style={{ display: "none" }} />
    </main>
  );
}
