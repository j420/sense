# SENSE release runbook

## Vercel configuration
Set `OPENAI_API_KEY` and `SENSE_PERCEPTION_ENABLED=true` only in Vercel server environments. Never set `VITE_OPENAI_KEY`. Configure `KV_REST_API_URL` and `KV_REST_API_TOKEN` for shared 20-requests-per-IP-per-minute limits. Preview and Production must use distinct OpenAI projects/keys and KV namespaces.

**Emergency controls:** set `SENSE_PERCEPTION_ENABLED=false` to hold all sensing without a redeploy; revoke/rotate `OPENAI_API_KEY` for suspected exposure; deploy the previous Vercel deployment to roll back.

## Android Chrome preview matrix
- [ ] Consent: cancel, manual mode, sensing mode, and weather disabled by default.
- [ ] Camera: allow, deny, revoke mid-session, reconnect, and end session.
- [ ] Network: offline, slow request, malformed response, 429, and kill switch all retain the current scene.
- [ ] Lifecycle: background/foreground, screen lock, audio interruption, and wake-lock loss.
- [ ] Hardware: compass unavailable, Bluetooth route changes, DND vibration suppression, portrait/landscape, and keyboard.
- [ ] Soak: 30 minutes on target Android Chrome; record battery, heat, memory, and request cadence.

## Privacy and incident response
No frame, feature text, or precise location is logged by the proxy. The UI requires consent before a camera or weather request. On abuse or unexpected spend, disable sensing, rotate the server key, inspect provider usage, and notify affected preview testers through the support channel.
