# Agricultural Field Demo Asset Attribution

This directory contains the openly licensed assets used by the VEGA
Agricultural RGB Field Recognition Demo environment. Runtime files are local,
optimized derivatives; original downloads are not committed. All field
boundaries, coverage routes, recognition results and flight paths remain
project-authored illustrative data only.

## 1. Ground Aerial Photograph & Derived Field Textures — Pexels License

**Source file:** `public/models/demos/agriculture/vega_field_aerial.jpg`

- **Title:** Aerial View of Green Farmlands with Trees
- **Author / photographer:** Dawid Zawiła
- **Source page:** https://www.pexels.com/photo/aerial-view-of-green-farmlands-with-trees-34677185/
- **Download URL used:** https://images.pexels.com/photos/34677185/pexels-photo-34677185.jpeg?cs=srgb&fm=jpg
- **Original dimensions:** 8,064 × 6,048 px
- **License:** Pexels License (free to use, modify and distribute; attribution not required but recorded here)
- **License URL:** https://www.pexels.com/license/

### Modifications made for this project

1. Cropped the upper 16:9 region (0, 0, 8064, 4536) so the scene includes the
   tree-lined farm road, neighboring fields at the top and realistic crop-row
   fields below.
2. Resized to 4096 × 2304 px for high-quality real-time texture use in the VEGA
   agricultural field demonstration.
3. Mildly adjusted color (saturation 0.98, brightness 0.98) and re-encoded as
   progressive JPEG quality 92 for natural configurator daylight.
4. Retained as the openly licensed source photograph, attribution record and
   base/reference for derived runtime textures and QA composite images.

### Derived runtime field textures (built from the Pexels photo above)

- `textures/vega_field_crop_rows_4k.jpg` (4096 × 4096 JPEG, ~6.3 MB): unique
  high-resolution crop-row texture mapped 1:1 over the enlarged 85 × 85 m
  selected square field at about 48 px/m (matching source density). Built from
  the photo's lower crop-row region (3,627 × 1,484 px) with a uniform ~1.13×
  resample, mild bright/dark half balancing, seam-free mirrored vertical
  continuation to cover 85 m, low-frequency brightness variation and a light
  unsharp mask. This avoids simply stretching the original terrain/photo
  texture while maintaining consistent texture density across the field.
- `textures/vega_neighbor_crop_rows_1k.jpg` (1024 × 1024 JPEG, ~0.35 MB):
  compact mirror-tiled crop-row tile derived from a different crop-row patch
  of the same photo, used with world-space UVs (24 m tile) on neighboring
  agricultural parcels with per-parcel tints and 0°/90° row orientation.
- Generator: `E:\Drone project\vega_medium\scripts\build_vega_agri_field_textures.py`.
- Land boundary, coverage route, neighboring parcel layout, flight passes,
  camera profiles, UI minimap and QA overlays are project-authored illustrative
  content derived from this licensed image; the source photo is not redistributed
  as a real farm survey.

## 2. Realistic Vegetation & Terrain Textures — Poly Haven (CC0)

**Publisher:** Poly Haven — https://polyhaven.com  
**License:** CC0 1.0 Universal (public domain dedication; no attribution
required, credit appreciated) — https://polyhaven.com/license

The runtime files under `vegetation/` and `textures/` are compact derivatives
prepared for real-time instancing/LOD use. Source 1k GLTF packages and original
textures were downloaded from Poly Haven's public API/CDN during development;
the large source downloads are not shipped in this repository.

### 2a. Trees — `tree_small_02`

- **Source asset:** Poly Haven *Tree Small 02* — https://polyhaven.com/a/tree_small_02
- **Runtime file:** `vegetation/tree_small_02_billboard.png` (695 × 1024 RGBA PNG, 1,009,944 bytes)
- **Download URL:** https://cdn.polyhaven.com/asset_img/thumbs/tree_small_02.png?width=1024&height=1024&format=png
- **Modifications / usage:** Poly Haven's transparent thumbnail render of the
  actual CC0 tree model is used as a crossed-plane tree billboard impostor.
  The runtime environment instances three crossed planes per tree position in
  three `InstancedMesh` batches with per-instance color variation and alpha
  cut-out. The original downloaded GLTF/BIN (2,062,487 triangles, ~95 MB) was
  evaluated and discarded for runtime GPU/memory reasons; intermediate
  decimated tree GLBs were deleted and are not shipped.

### 2b. Shrubs — `shrub_02`

- **Source asset:** Poly Haven *Shrub 02* — https://polyhaven.com/a/shrub_02
- **Runtime files:**
  - `vegetation/shrub_02.glb` (~1.68 MB): optimized high-detail LOD model
  - `vegetation/shrub_02_a_billboard.png`, `vegetation/shrub_02_b_billboard.png`:
    transparent distant billboard cards cropped from Poly Haven's CC0 thumbnail
    render `https://cdn.polyhaven.com/asset_img/thumbs/shrub_02.png?width=512&height=512&format=png`
- **Modifications:** From the Poly Haven 1k GLTF package, selected the
  `shrub_02_a` plant, flattened its placement, decimated to 2,580 triangles
  with Blender's collapse modifier, moved the base to the origin and exported
  as a GLB with embedded JPEG textures (quality 82). Runtime shrubs use
  `THREE.LOD`: the optimized GLB up close and crossed billboard cards farther
  away. Generator: `E:\Drone project\vega_medium\scripts\optimize_vega_agri_vegetation.py`.

### 2c. Grasses / Crop Clumps — `grass_medium_01`

- **Source asset:** Poly Haven *Grass Medium 01* — https://polyhaven.com/a/grass_medium_01
- **Runtime files:**
  - `vegetation/grass_medium_large.glb` — 2,055 triangles
  - `vegetation/grass_medium_mid.glb` — 1,257 triangles
  - `vegetation/grass_medium_tall.glb` — 290 triangles
- **Modifications:** Selected three clump variants from the Poly Haven 1k GLTF
  package, flattened placement, decimated the large/mid variants (0.32 / 0.55
  ratios, tall kept at 1.0), moved bases to the origin and exported GLBs with
  embedded JPEG textures (quality 82). The runtime environment uses these as
  `InstancedMesh` batches for field-border grass, roadside grass and crop-row
  tufts. Generator: `E:\Drone project\vega_medium\scripts\optimize_vega_agri_vegetation.py`.

### 2d. Terrain & Road Textures

- **Terrain:** Poly Haven *Aerial Grass Rock* 2k diffuse texture —
  https://polyhaven.com/a/aerial_grass_rock
  - **Runtime file:** `textures/aerial_grass_rock_diff_2k.jpg`
  - **Download URL:** https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/aerial_grass_rock/aerial_grass_rock_diff_2k.jpg
  - **Usage:** repeating texture on the rolling outer terrain mesh, combined
    with vertex color variation and natural lighting.
- **Dirt road:** Poly Haven *Dirt Aerial 02* 2k diffuse texture —
  https://polyhaven.com/a/dirt_aerial_02
  - **Runtime file:** `textures/dirt_aerial_02_diff_2k.jpg`
  - **Download URL:** https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/dirt_aerial_02/dirt_aerial_02_diff_2k.jpg
  - **Usage:** repeating texture on project-authored farm-road ribbon meshes.

## 3. Project-Authored Illustrative Content

The following are original project-authored content created for this
educational demonstration and are not third-party assets:

- Enlarged square selected field boundary (85 × 85 m, about 6× the previous
  14.2 m bounding longest side), neighboring agricultural field layout (16
  parcels of crop/meadow/stubble kinds), coverage route (10-lane spline,
  ~775 m), flight-pass waypoints and central-difference heading data.
- Pre-authored 36 s presentation timeline: takeoff/observation/recognition/
  route stages, three representative low-speed cinematic field passes with
  brief fade transitions, coverage progression, landing and touchdown data.
- Expanded 1900 × 1900 m rolling base terrain mesh with vertex-color macro
  variation and distant hills, sky gradient shader dome (760 m radius),
  atmospheric fog, natural hemisphere/sun/fill lighting and soft sun shadows,
  extended narrow dirt farm-road ribbons, field border ribbons, and shared
  material/geometry instanced vegetation placement data (trees primarily around
  field boundaries + distant shelter belts, shrub LOD positions, dense/sparse
  crop-row tufts and border/roadside grass).
- Cinematic third-person adaptive camera profiles (wide initial establishing
  shot, original-scale normal follow distance, wide final overview), smoothing
  and pointer orbit/zoom handling; presentation-only propeller spin/blur
  effect shaders; thin simulated field boundary, subtle highlight, route line,
  gradual coverage and small recognition indicators.
- Deterministic QA composites under `E:\Drone project\vega_medium\renders\`
  (`vega_agri_overhaul_*.png`) generated from the local assets/data by
  `scripts/render_vega_agri_demo_stages.py`, using Blender-rendered vegetation
  sprites (`scripts/render_vega_agri_vegetation_sprites.py`) and the actual
  VEGA Quad sprite render (`scripts/render_vega_demo_sprite.py`). They are
  deterministic illustrative composites from the visual-overhaul pass (not
  browser captures or Visual QA agent runs) and were not regenerated after the
  later field-scale rework; runtime dimensions are defined in
  `src/three/demos/vegaFieldDemoData.ts`.

No real farm survey data, real computer-vision inference, autonomous navigation,
flight planning, aerodynamic solver or validated agricultural hardware/software
is represented.

- **Multispectral simulation map:** the five VEGA multispectral vegetation condition categories/colours, organic stress regions and scan order are project-authored deterministic procedural content generated in `src/three/demos/vegetationConditionMap.ts`; no third-party multispectral imagery, NDVI data or external dataset is bundled.
