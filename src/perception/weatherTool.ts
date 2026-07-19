export interface Weather { tempC: number; windKmh: number; code: number; text: string; }
type PositionLike = { coords: { latitude: number; longitude: number } };
const TTL_MS = 600_000;
const FAIL_TTL_MS = 60_000;
const labels: Record<number, string> = { 0: "clear", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "rime fog", 51: "drizzle", 61: "rain", 71: "snow", 80: "showers", 95: "thunderstorm" };
export class WeatherTool {
  constructor(private readonly enabled = true) {}
  private cached: Weather | null = null; private cachedAt = 0; private failedAt = 0;
  async get(): Promise<Weather | null> {
    if (!this.enabled) return null;
    const now = Date.now();
    if (this.cached && now - this.cachedAt < TTL_MS) return this.cached;
    // Back off after a failure (denied geolocation, network error) instead of retrying every capture.
    if (now - this.failedAt < FAIL_TTL_MS) return null;
    try {
      const position = await this.position();
      // Coarsen coordinates before disclosing them to the third-party weather API; regional accuracy is sufficient.
      const coarsen = (value: number): string => String(Math.round(value * 10) / 10);
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({ latitude: coarsen(position.coords.latitude), longitude: coarsen(position.coords.longitude), current: "temperature_2m,weather_code,wind_speed_10m", timezone: "auto" }).toString();
      const response = await fetch(url); if (!response.ok) return this.markFailed();
      const data: unknown = await response.json(); if (!isCurrent(data)) return this.markFailed();
      const weather = { tempC: data.current.temperature_2m, windKmh: data.current.wind_speed_10m, code: data.current.weather_code, text: labels[data.current.weather_code] ?? "unknown" };
      this.cached = weather; this.cachedAt = Date.now(); return weather;
    } catch { return this.markFailed(); }
  }
  private markFailed(): null { this.failedAt = Date.now(); return null; }
  toFeatureString(weather: Weather | null): string { return weather ? `weather: ${weather.text} ${Math.round(weather.tempC)}C wind ${Math.round(weather.windKmh)}km/h` : "weather: unknown"; }
  private position(): Promise<PositionLike> { return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject)); }
}
function isCurrent(value: unknown): value is { current: { temperature_2m: number; wind_speed_10m: number; weather_code: number } } { if (!value || typeof value !== "object" || !("current" in value)) return false; const current=(value as {current:unknown}).current; return !!current && typeof current === "object" && "temperature_2m" in current && "wind_speed_10m" in current && "weather_code" in current; }
