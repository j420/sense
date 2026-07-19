export interface CameraSession {
  stop(): void;
}

const MAX_CAPTURE_EDGE = 512;
const LUMA_EDGE = 32;

export class FrameGrabber {
  private readonly captureCanvas = document.createElement("canvas");
  private readonly captureContext: CanvasRenderingContext2D;
  private readonly lumaCanvas = document.createElement("canvas");
  private readonly lumaContext: CanvasRenderingContext2D;
  private readonly luma = new Float32Array(LUMA_EDGE * LUMA_EDGE);

  constructor(private readonly video: HTMLVideoElement) {
    const captureContext = this.captureCanvas.getContext("2d", { willReadFrequently: true });
    const lumaContext = this.lumaCanvas.getContext("2d", { willReadFrequently: true });

    if (!captureContext || !lumaContext) {
      throw new Error("Canvas 2D context is unavailable.");
    }

    this.captureContext = captureContext;
    this.lumaContext = lumaContext;
    this.lumaCanvas.width = LUMA_EDGE;
    this.lumaCanvas.height = LUMA_EDGE;
  }

  grab(): { jpegBase64: string; width: number; height: number } {
    const { width, height } = this.captureSize();
    this.captureCanvas.width = width;
    this.captureCanvas.height = height;
    this.captureContext.drawImage(this.video, 0, 0, width, height);

    return {
      jpegBase64: this.captureCanvas.toDataURL("image/jpeg", 0.6).replace("data:image/jpeg;base64,", ""),
      width,
      height
    };
  }

  grabLuma(): Float32Array {
    this.lumaContext.drawImage(this.video, 0, 0, LUMA_EDGE, LUMA_EDGE);
    const rgba = this.lumaContext.getImageData(0, 0, LUMA_EDGE, LUMA_EDGE).data;

    for (let pixel = 0, channel = 0; pixel < this.luma.length; pixel += 1, channel += 4) {
      this.luma[pixel] = (
        0.2126 * (rgba[channel] ?? 0) +
        0.7152 * (rgba[channel + 1] ?? 0) +
        0.0722 * (rgba[channel + 2] ?? 0)
      ) / 255;
    }

    return this.luma;
  }

  grabRgbMean(): { r: number; g: number; b: number } {
    this.lumaContext.drawImage(this.video, 0, 0, LUMA_EDGE, LUMA_EDGE);
    const rgba = this.lumaContext.getImageData(0, 0, LUMA_EDGE, LUMA_EDGE).data;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let channel = 0; channel < rgba.length; channel += 4) {
      r += rgba[channel] ?? 0;
      g += rgba[channel + 1] ?? 0;
      b += rgba[channel + 2] ?? 0;
    }
    const pixels = Math.max(1, rgba.length / 4);
    return { r: r / pixels, g: g / pixels, b: b / pixels };
  }

  private captureSize(): { width: number; height: number } {
    const sourceWidth = this.video.videoWidth;
    const sourceHeight = this.video.videoHeight;
    const longestEdge = Math.max(sourceWidth, sourceHeight);

    if (longestEdge === 0) {
      throw new Error("Camera frame is unavailable.");
    }

    const scale = Math.min(1, MAX_CAPTURE_EDGE / longestEdge);
    return {
      width: Math.max(1, Math.round(sourceWidth * scale)),
      height: Math.max(1, Math.round(sourceHeight * scale))
    };
  }
}

export async function startCamera(onEnded: () => void): Promise<CameraSession & { video: HTMLVideoElement }> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" }
  });
  const tracks = stream.getVideoTracks();

  for (const track of tracks) {
    track.addEventListener("ended", onEnded, { once: true });
  }

  const video = document.createElement("video");
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  void video.play().catch(() => undefined);
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Camera video initialization timed out.")), 5_000);
      video.addEventListener("loadedmetadata", () => { clearTimeout(timeout); resolve(); }, { once: true });
      video.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Camera video failed to initialize.")); }, { once: true });
    });
  } catch (error) {
    video.srcObject = null;
    for (const track of tracks) track.stop();
    throw error;
  }
  return {
    video,
    stop: (): void => {
      video.srcObject = null;
      for (const track of tracks) {
        track.stop();
      }
    }
  };
}
