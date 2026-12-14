# Chiller & Heat-Pump Model Explorer

Static web app (no server, no build needed): open `index.html` in a browser.

* **Data**: `data/models.js` is generated from the six EnergyPlus IDF files in the parent folder:
  `node tools/build-data.mjs` (re-run after changing an IDF; needs Node 18+).
* **Checks**: `node tools/validate.mjs` (curve normalisation at rated points, finite outputs, non-physical scan).
* **Load IDF...** (top right) parses any other IDF in the browser using the same parser (`js/idf-parser.js`).
* Libraries (Plotly, KaTeX) are vendored in `lib/`, so it works offline.

Files: `js/curves.js` (curve evaluators + LaTeX) · `js/families.js` (measurements, physics, equations, flowchart layouts per model family) · `js/flowchart.js` · `js/charts.js` · `js/app.js` / `js/views.js` (UI).

## Tools
* `node tools/build-data.mjs` regenerates `data/models.js` from the IDF files.
* `node tools/validate.mjs` checks curve normalisation, finite outputs and non-physical regions.
* `node tools/check-flows.mjs` checks that no routed flowchart edge crosses a box (all flowchart variants).

## Flowchart and schematics
`js/flowchart.js` routes every edge orthogonally with A* on an 8 px grid (boxes are obstacles; bends, overlaps and crossings are penalised) and assigns each edge its own port. `js/schematics.js` draws the equipment and sensor positions for chillers, packaged DX / air-source heat-pump units and water-source heat pumps.
