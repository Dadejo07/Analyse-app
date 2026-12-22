# iPad-app (proef)

De webapp uit de hoofdmap, met de videospeler van Apple eronder. De webbestanden worden bij het bouwen gekopieerd; `native.js` koppelt ze aan de iPad.

- Openen: `Analyse.xcodeproj` in Xcode, bij Signing je eigen team kiezen, iPad selecteren, Run.
- Koppeling testen zonder iPad: `node ios/test/bridge.test.js` (Playwright nodig).
