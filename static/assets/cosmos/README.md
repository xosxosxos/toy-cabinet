# Cosmic media credits

## 2026-07-12 NASA asset catalog expansion

All files below are local deployment copies from NASA's official 3D Resources repository. Runtime selection is randomized by category, so the catalog may be broad without loading every model in one scene.

- Orbiters and observatories: `voyager.glb`, `cassini-huygens.glb`, `juno.glb`, `parker-solar-probe.glb`, `spitzer.glb`, `hubble.glb`, `iss.glb`, `jwst.glb`, `osiris-rex.glb`, `galileo.glb`.
- Free-flight spacecraft: `apollo-lunar-module.glb`, `space-shuttle.glb`.
- Launch vehicles: `ares-1.glb`, `saturn-v.glb`.
- Small body and stellar remnant: `asteroid-rq36.glb`, `cygnus-loop-supernova.glb`.
- Observation textures: `venus.jpg`, `neptune.jpg`, `pluto.jpg`, `moon.jpg`, `titan.jpg`, `europa.jpg`, `io.jpg`, `triton.jpg`.
- Repository source: https://github.com/nasa/NASA-3D-Resources
- Catalog and media guidance: https://science.nasa.gov/3d-resources/ and https://www.nasa.gov/nasa-brand-center/images-and-media/

`draco/draco_decoder.wasm` and `draco/draco_wasm_wrapper.js` are local Three.js decoder files required by Draco-compressed NASA GLB resources.

### Additional Webb backgrounds

- `backgrounds/pillars-of-creation-miri.png`
  - Subject: Webb MIRI view of the Pillars of Creation.
  - Credit: NASA, ESA, CSA, STScI; image processing by Joseph DePasquale and Alyssa Pagan (STScI).
  - Source: https://science.nasa.gov/asset/webb/pillars-of-creation-miri-image/
- `backgrounds/webb-first-deep-field.png`
  - Subject: Webb First Deep Field, SMACS 0723.
  - Credit: NASA, ESA, CSA, STScI.
  - Source: https://science.nasa.gov/asset/webb/webbs-first-deep-field-unveiled-nircam-image/

The background media in this folder is stored locally so the NAS application does not depend on an external network at runtime.

## Lagoon Nebula: Visible and Infrared Views

- Source: https://science.nasa.gov/asset/hubble/lagoon-nebula-visible-and-infrared-views/
- Credit: NASA, ESA, and G. Bacon (STScI); optical and infrared images: NASA, ESA, and STScI.
- `lagoon-nebula-4k.mp4`: 3840 × 2160, 17 FPS desktop source.
- `lagoon-nebula-1080p.mp4`: 1920 × 1080, 30 FPS narrow-screen source.
- `lagoon-nebula-poster.jpg`: 2560 × 1440 fallback poster.

NASA is acknowledged as the source. Inclusion of this media does not imply NASA endorsement. Usage remains subject to NASA's official media guidelines: https://www.nasa.gov/nasa-brand-center/images-and-media/

## NASA spacecraft models

These GLB files are loaded locally by the global React Three Fiber scene. NASA's 3D Resources hub states that the assets are free to download and use; NASA remains credited and no endorsement is implied.

- `models/new-horizons.glb`
  - Subject: NASA New Horizons spacecraft.
  - Credit: NASA Visualization Technology Applications and Development (VTAD).
  - Source page: https://science.nasa.gov/resource/new-horizons-3d-model/
  - Original asset: https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/n/New_Horizons.glb
- `models/pegasus-xl.glb`
  - Subject: Pegasus XL launch vehicle.
  - Credit: NASA Visualization Technology Applications and Development (VTAD).
  - Source page: https://science.nasa.gov/resource/pegasus-xl-3d-model/
  - Original asset: https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/p/e/Pegasus_XL.glb

Repository and usage references:

- https://science.nasa.gov/3d-resources/
- https://github.com/nasa/NASA-3D-Resources
- https://www.nasa.gov/nasa-brand-center/images-and-media/

## Additional orbital-physics assets

### Spacecraft and launch vehicles

- `models/explorer-1.glb`
  - Subject: Explorer 1 spacecraft.
  - Credit: NASA/JPL-Caltech.
  - Source: https://science.nasa.gov/mission/explorer-1/about/
- `models/atlas-v-401.glb`
  - Subject: Atlas V 401 launch vehicle.
  - Credit: NASA Visualization Technology Applications and Development (VTAD).
  - Source: https://science.nasa.gov/resource/atlas-v-401-3d-model/
- `models/saturn.glb`
  - Subject: Saturn and its ring system.
  - Credit: NASA Visualization Technology Applications and Development (VTAD).
  - Source: https://science.nasa.gov/resource/saturn-3d-model/

### Observation-derived planet textures

- `textures/earth.jpg`
  - USGS topography-like map from the JPL/Caltech planetary-map database.
  - Credit: USGS and NASA/Jet Propulsion Laboratory.
  - Source: https://science.nasa.gov/3d-resources/earth-a/
- `textures/mars.jpg`
  - Viking imagery processed by USGS.
  - Credit: NASA/Jet Propulsion Laboratory and Caltech.
  - Source: https://science.nasa.gov/3d-resources/mars/
- `textures/jupiter.jpg`
  - Voyager imagery from the JPL/Caltech planetary-map database.
  - Credit: JPL and Caltech.
  - Source: https://science.nasa.gov/3d-resources/jupiter/

### Deep-field background sequence

- `backgrounds/exposed-cranium-nebula.jpg`
  - Webb NIRCam and MIRI composite, 2000 × 1027 local rendition.
  - Credit: NASA, ESA, CSA, STScI; image processing by Joseph DePasquale (STScI).
  - Source: https://science.nasa.gov/asset/webb/exposed-cranium-nebula-nircam-and-miri-images/
- `backgrounds/bullet-cluster.jpg`
  - Webb NIRCam observation, 2000 × 839 local rendition.
  - Credit: NASA, ESA, CSA, STScI; science team listed on the source page.
  - Source: https://science.nasa.gov/asset/webb/bullet-cluster-nircam-image/
