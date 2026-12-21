# orbit-rooktest

Automatische controle van de orbit-shim die op <https://uijl.org/orbit/> draait.
Geen npm-afhankelijkheden: alleen node en een Chrome/Chromium.

## Wat er getest wordt

| onderdeel | wat |
|---|---|
| `spec-math` | Leest de echte functies uit `orbit.js` en rekent 60 combinaties door: blijft de horizon waterpas, blijft het draaipunt staan, klopt de camera-terugwinning uit de ModelView, en staat de shader-patch nog achter `ModelViewMat` (wereldruimte). |
| `spec-gl` | Echte WebGL2: een wereld-shader in exact de vorm die de client genereert. Controleert dat `uOrbit` in de shader staat, dat orbit aan het beeld verandert en dat orbit uit het beeld **exact** terugzet. |
| `spec-muis` | Nagebootste client: geen echte pointer lock, bewegen geeft netto nul camerabeweging, een klik komt als één klik in het midden aan, slepen is kijken zonder blok te plaatsen, en met een GUI open gaat alles ongewijzigd door. |
| `spec-client` | De echte client op `uijl.org/orbit/`: shim actief, shaders gepatcht, geen shaderfouten, muis vrij. |

## Lokaal draaien

```bash
node tests/run.mjs --geen-browser   # alleen rekenwerk
node tests/run.mjs --browser        # rekenwerk + WebGL2 + muis
node tests/run.mjs --client         # alles, inclusief de echte client
```

`orbit.js` wordt opgehaald van `ORBIT_URL` (standaard de live versie). Met
`ORBIT_FILE=/pad/orbit.js` gebruik je een lokaal bestand. Browser kiezen met `CHROME`.

## CI

`.github/workflows/orbit-smoke.yml` draait drie jobs: rekenwerk, browser, en de echte
client (bij workflow_dispatch en volgens schema, niet bij elke push).
