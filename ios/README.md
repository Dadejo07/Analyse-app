# iPad-app (proef)

De webapp uit de hoofdmap, met de videospeler van Apple eronder. De webbestanden worden bij het bouwen gekopieerd; `native.js` koppelt ze aan de iPad.

- Openen: `Analyse.xcodeproj` in Xcode, bij Signing je eigen team kiezen, iPad selecteren, Run.
- Testen zonder iPad (Playwright nodig): `node ios/test/bridge.test.js` en `node ios/test/drawing.test.js <video.webm>`.
