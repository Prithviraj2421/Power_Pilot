# Screenshots

Landing, pipeline view (theatre), workspace overview, KPI explanation, data galaxy, proof wall and the Power BI window, at 375 px and 1440 px, in the dark and
light themes: `<screen>-<width>-<theme>.png`. Taken with the installed Chrome by `frontend/e2e/screenshots.mjs`.

- The workspace shots come from a real upload of `private/demo_files/2_superstore_retail.csv` against the local backend; the proof wall from the legacy
  report in the same folder (three planted mistakes).
- The **Power BI window is shot against fixture responses**: no Power BI Desktop is attached, so these show the layout, not a real model.
- The pipeline view is caught half way by slowing the stream on the browser side (the server runs at its normal speed).
- `lighthouse.json` is the output of `frontend/e2e/lighthouse.mjs`.

To regenerate: start the backend (`POWERPILOT_DATA_DIR=../private/demo_data`), `npm run dev` in `frontend/`, then `node e2e/screenshots.mjs`.
