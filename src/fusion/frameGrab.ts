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

export async function startCamera(onEnded: () => void): Promise<CameraSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" }
  });
  const tracks = stream.getVideoTracks();

  for (const track of tracks) {
    track.addEventListener("ended", onEnded, { once: true });
  }

  return {
    stop: (): void => {
      for (const track of tracks) {
        track.stop();
      }
    }
  };
}
