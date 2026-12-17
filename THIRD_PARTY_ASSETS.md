# Third-Party Assets

## VEGA Agricultural Field Demo Assets - Pexels License + Poly Haven (CC0)

### Ground aerial photograph — Pexels License

- **Asset:** `public/models/demos/agriculture/vega_field_aerial.jpg`
- **Title:** Aerial View of Green Farmlands with Trees
- **Author / photographer:** Dawid Zawiła
- **Source page:** https://www.pexels.com/photo/aerial-view-of-green-farmlands-with-trees-34677185/
- **Download URL:** https://images.pexels.com/photos/34677185/pexels-photo-34677185.jpeg?cs=srgb&fm=jpg (8,064 × 6,048 px original)
- **License:** Pexels License (free to use, modify and distribute; attribution not required but recorded)
- **License URL:** https://www.pexels.com/license/
- **Modifications:** cropped the upper 16:9 region (0,0,8064,4536) including tree-lined farm road, top neighboring fields and crop-row fields; resized to 4096 × 2304; saturation 0.98, brightness 0.98; re-encoded as progressive JPEG quality 92. See `public/models/demos/agriculture/ATTRIBUTION.md`.
- **Usage:** openly licensed source photograph/attribution record and source for derived runtime field textures and deterministic QA composites. Runtime uses derived textures below rather than stretching this photo across the enlarged field.
- **Derived runtime field textures (same Pexels License):**
  - `public/models/demos/agriculture/textures/vega_field_crop_rows_4k.jpg` — 4096 × 4096 unique crop-row texture (~48 px/m) for the enlarged 85 × 85 m selected square field; assembled from the photo's lower crop-row swaths with a uniform ~1.13× resample, bright/dark balancing, seam-free mirrored vertical continuation, low-frequency variation and light sharpening. Not a simple stretch of the original texture.
  - `public/models/demos/agriculture/textures/vega_neighbor_crop_rows_1k.jpg` — 1024 × 1024 mirror-tiled crop-row tile from a different photo patch for neighboring agricultural parcels (world-space 24 m tile, per-parcel tints/row rotation).
  - Generator: `E:\Drone project\vega_medium\scripts\build_vega_agri_field_textures.py`. Detailed provenance/modifications in `public/models/demos/agriculture/ATTRIBUTION.md`.

### Realistic vegetation & terrain textures — Poly Haven (CC0 1.0)

- **Publisher / source:** Poly Haven (https://polyhaven.com)
- **License:** CC0 1.0 Universal (Public Domain Dedication) — https://polyhaven.com/license — attribution not required, credit appreciated. Commercial use, modification and redistribution allowed.
- **Runtime files under `public/models/demos/agriculture/`:**
  - `vegetation/tree_small_02_billboard.png` — transparent CC0 Poly Haven *Tree Small 02* thumbnail render (https://polyhaven.com/a/tree_small_02), 695 × 1024 PNG, used as instanced crossed-plane tree impostors. Original ~95 MB / 2,062,487-triangle GLTF source was evaluated and not shipped; discarded intermediate decimations are not bundled.
  - `vegetation/shrub_02.glb` — optimized derivative of Poly Haven *Shrub 02* (https://polyhaven.com/a/shrub_02): selected `shrub_02_a`, decimated to 2,580 triangles, origin-grounded, embedded JPEG textures quality 82, ~1.68 MB.
  - `vegetation/shrub_02_a_billboard.png`, `vegetation/shrub_02_b_billboard.png` — distant shrub billboard cards cropped from Poly Haven's CC0 *Shrub 02* thumbnail render (https://cdn.polyhaven.com/asset_img/thumbs/shrub_02.png?width=512&height=512&format=png).
  - `vegetation/grass_medium_large.glb` (2,055 tris), `vegetation/grass_medium_mid.glb` (1,257 tris), `vegetation/grass_medium_tall.glb` (290 tris) — optimized clump variants from Poly Haven *Grass Medium 01* (https://polyhaven.com/a/grass_medium_01), origin-grounded with embedded JPEG textures quality 82, used in instanced field-border, roadside and crop-tuft batches.
  - `textures/aerial_grass_rock_diff_2k.jpg` — Poly Haven *Aerial Grass Rock* 2k diffuse texture (https://polyhaven.com/a/aerial_grass_rock), used on the enlarged 1900 × 1900 m rolling outer terrain and tinted neighbor meadow parcels with vertex color variation.
  - `textures/dirt_aerial_02_diff_2k.jpg` — Poly Haven *Dirt Aerial 02* 2k diffuse texture (https://polyhaven.com/a/dirt_aerial_02), used on farm-road ribbon meshes and tinted neighbor stubble parcels.
- **Optimization scripts:** `E:\Drone project\vega_medium\scripts\optimize_vega_agri_vegetation.py` (GLB derivatives), `scripts/render_vega_agri_vegetation_sprites.py` (QA-only sprites rendered from the real GLBs).
- **Detailed provenance / modifications:** `public/models/demos/agriculture/ATTRIBUTION.md`.

### QA overhaul composites (project-generated, not browser captures)

`E:\Drone project\vega_medium\renders\vega_agri_overhaul_environment_overview.png`,
`vega_agri_overhaul_vegetation_closeup.png`, `vega_agri_overhaul_takeoff.png`,
`vega_agri_overhaul_forward_inclined_flight.png`, `vega_agri_overhaul_turning.png`,
`vega_agri_overhaul_propeller_motion_blur.png`, `vega_agri_overhaul_rgb_camera_preview.png`,
`vega_agri_overhaul_wide_field_recognition.png`, `vega_agri_overhaul_final_cinematic_overview.png`
— deterministic composites from the actual local photo, CC0 vegetation sprites/textures,
VEGA Quad sprite and pre-authored demo data, generated by
`E:\Drone project\vega_medium\scripts\render_vega_agri_demo_stages.py`.

## Thermal Demo Human - Innerscene "Sam" (MakeHuman/MPFB CC0)

- **Asset:** Idle standing – Sam 3D Person, Animated
- **Author / publisher:** Innerscene
- **Underlying character system:** MakeHuman / MPFB CC0 body, rig and skin assets
- **Original source page:**
  https://www.innerscene.com/tools/library/3d-parts/idle-standing-sam-3d-person-animated-1f9f1217
- **Download used:**
  https://www.innerscene.com/api/library/idle-standing-sam-3d-person-animated-1f9f1217/download
- **MakeHuman asset source:**
  https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html
- **License:** CC0 1.0 Universal (Public Domain Dedication)
- **License URL:** https://creativecommons.org/publicdomain/zero/1.0/
- **Attribution required:** No. Innerscene/MakeHuman credit is optional.
- **Commercial use:** Allowed.
- **Modification and redistribution:** Allowed under CC0.
- **Original downloaded GLB:** `innerscene_sam_idle_animated.glb`
  - 21,109,960 bytes
  - SHA-256 `bbce6e51c8f46ed9e0ed6312ed89ba7e4b03a8bf5374d4f307ca24325a2c7822`
- **Processed project GLB:** `public/models/demos/thermal/human.glb`
  - 4,818,328 bytes
  - SHA-256 `af81b3300e133df7acc932cf37c43335d8441137ad13adda27ed71d450d4af56`
  - 67,913 triangles
  - 56-bone skinned rig
  - `Idle_Standing` animation, 6.000 s loop
  - 2048 px maximum texture dimension; embedded WebP textures
- **Modifications made for this project:**
  - Removed the pack’s illustrative ground sphere and the unnecessary phone accessory.
  - Conservatively decimated the body/clothing/hair/shoes while retaining the eyes, eyelashes,
    eyebrows, teeth, fingers and UVs.
  - Resized oversized textures to 2048 px and encoded the embedded images as WebP.
  - Added a per-vertex illustrative thermal-heat attribute for the simulated thermal preview.
  - Normalised the runtime character to 1.78 m with the soles at the demo ground.
  - Retained the 56-bone rig and the 6-second `Idle_Standing` loop.
- **License copies:**
  - `public/models/demos/thermal/LICENSE.txt`
  - `E:\Drone project\thermal_redesign_qa\HUMAN_CANDIDATES.md` (candidate research)

This asset is used only in the Thermal / RGB camera demonstration environment and is not part
of the drone component catalog.

## Workshop Environment (procedural, project-authored structure + Poly Haven tools)

- **Project-authored assets:** wooden workbench, rubber assembly mat, workshop walls,
  tool pegboard, overhead task lamp, parts tray and fasteners, peg clips, and soft
  contact-shadow decals.
- **Source:** generated at runtime in `src/three/scene/workshopEnvironment.ts` from
  Three.js primitive geometries and procedural canvas textures (`drawWoodTexture`,
  `drawRubberTexture`, `drawPegboardTexture`, `makeSoftShadowTexture`).
- **Hand tools:** screwdriver, combination wrench and pliers now use downloaded CC0
  models from Poly Haven stored under `public/models/workshop/tools/` (details below).
- **License / attribution for generated environment:** original project code and
  generated textures. Procedural textures are deterministic (seeded canvas drawing).

## Workshop Hand Tools — Poly Haven (CC0)

- **Assets:**
  - Screwdriver — author PierreB3D — https://polyhaven.com/a/screwdriver
  - Combination Wrench — author BKS — https://polyhaven.com/a/combination_wrench
  - Pliers — author PierreB3D — https://polyhaven.com/a/pliers
- **Publisher / source:** Poly Haven (https://polyhaven.com)
- **License:** CC0 1.0 Universal (Public Domain Dedication)
- **License URL:** https://creativecommons.org/publicdomain/zero/1.0/
- **Attribution required:** No (Poly Haven credit appreciated).
- **Commercial use / modification / redistribution:** Allowed under CC0.
- **Files bundled (1k glTF sets with 1k JPG textures):**
  - `public/models/workshop/tools/screwdriver/` (`screwdriver.gltf`,
    `screwdriver.bin`, `textures/screwdriver_{diff,nor_gl,arm}_1k.jpg`)
  - `public/models/workshop/tools/wrench/` (`wrench.gltf`,
    `combination_wrench.bin`, `textures/combination_wrench_{diff,nor_gl,arm}_1k.jpg`)
  - `public/models/workshop/tools/pliers/` (`pliers.gltf`, `pliers.bin`,
    `textures/pliers_{diff,nor_gl,arm}_1k.jpg`)
- **Modifications made for this project:** models are centered on their bounding box
  pivots, scaled and positioned as bench and pegboard props; PBR materials use the
  workshop environment map for reflections. Mesh and texture data are otherwise unchanged.

## VEGA Frame and Arm-to-Base Clamp Attachments (project-authored)

- **Assets:** `public/models/frames/vega/vega_core.glb`, `vega_quad.glb`, `vega_hexa.glb`, `vega_arm.glb`, `vega_motor_mount.glb`, shell/landing components.
- **Source:** original project-authored procedural Blender geometry generated by `E:\Drone project\vega_medium\scripts\build_vega_family.py` (arm root clamp/bracket and latch child nodes; shell/chassis/landing geometry preserved).
- **Editable Blender sources:** `E:\Drone project\vega_medium\frames\vega_{core,quad,hexa}.blend`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_arm_attachment_quad_detail.png`, `vega_arm_attachment_hexa_detail.png`, `vega_arm_attachment_views.png`, `vega_arm_attachment_animation.png`.
- **License:** original project work; conceptual visual clamp hardware only, not a validated mechanical clamp design.

## VEGA Compact Coaxial Motor Modules (project-authored)

- **Assets:** `public/models/motors/medium/vega_coaxial_reinforced.glb` (single reinforced coaxial motor for dual propellers).
  The removed three-variant coaxial motor family is preserved only as backup under
  `E:\Drone project\vega_medium\backups\removed_three_coaxial_motor_variants\`.
- **Source:** original project-authored procedural Blender geometry generated by
  `E:\Drone project\vega_medium\scripts\build_vega_coaxial_motors.py`.
- **Editable Blender sources:** `E:\Drone project\vega_medium\components\motors\vega_coaxial_motor_reinforced.blend`
  (single compact reinforced arm-centered housing module with cooling fins, metal trim, copper accent, inboard arm-clamp sleeve and top/bottom anchors).
- **Workspace exports:** `E:\Drone project\vega_medium\exports\motors\vega_coaxial_reinforced.glb`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_coaxial_motor_standalone.png`,
  `vega_coaxial_motor_side_view.png`, `vega_coaxial_motor_side_closeup.png`,
  `vega_coaxial_arm_housing_perspective.png`, `vega_standard_vs_coaxial_motor_comparison.png`,
  `vega_quad_coaxial_motors.png`, `vega_hexa_coaxial_motors.png`,
  `vega_coaxial_motor_propeller_closeup.png`.
- **License:** original project work; conceptual visual asset only, with no validated KV, thrust,
  current, efficiency or flight-performance data.

## VEGA V40 / V55 / V70 Individual ESC Concepts (project-authored)

- **Assets:** `public/models/escs/vega/esc_v40.glb` (compact dark housing + small metallic heatsink), `public/models/escs/vega/esc_v55.glb` (larger rectangular housing + pronounced cooling fins + surface details), `public/models/escs/vega/esc_v70.glb` (heavy-duty metallic housing + distinct chunky heatsink geometry).
- **Catalog mapping:** `esc-v40`, `esc-v55`, `esc-v70`; VEGA-only selection pool in `escCompatibility.ts`. Existing `escs.ts` electrical specifications are unchanged.
- **Source:** original project-authored procedural Blender geometry generated by `E:\Drone project\vega_medium\scripts\build_vega_escs.py`.
- **Editable Blender sources:** `E:\Drone project\vega_medium\components\escs\vega_esc_{v40,v55,v70}.blend`.
- **Workspace exports:** `E:\Drone project\vega_medium\exports\escs\vega\esc_{v40,v55,v70}.glb`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_esc_v40_standalone.png`, `vega_esc_v55_standalone.png`, `vega_esc_v70_standalone.png`, `vega_esc_family_comparison.png`, `vega_internal_electronics_v40.png`, `vega_internal_electronics_v55.png`, `vega_internal_electronics_v70.png`, `vega_quad_esc_overview.png`, `vega_hexa_esc_overview.png`, `vega_quad_hexa_esc_overview.png`.
- **License:** original project work; conceptual visual representations only, not validated physical hardware designs.

## VEGA B6 10000 / B8 12000 / B12 16000 Hard-Case Battery Concepts (project-authored)

- **Assets:** `public/models/batteries/vega/vega_battery_b6_10000.glb` (compact hard case), `vega_battery_b8_12000.glb` (larger case with top rails/vent details), `vega_battery_b12_16000.glb` (long heavy-duty case with side armor latches and deep ribs). All have dark rounded graphite housings, integrated carrying handles, LED charge indicators and protected connector representations.
- **Catalog mapping:** `battery-b6-10000`, `battery-b8-12000`, `battery-b12-16000`; VEGA-only selection pool in `batteryCompatibility.ts`. Existing `batteries.ts` electrical specifications, mass/energy calculations, validator behavior and Aster 450 small-pack mappings are unchanged.
- **Source:** original project-authored procedural Blender geometry generated by `E:\Drone project\vega_medium\scripts\build_vega_batteries.py`.
- **Editable Blender sources:** `E:\Drone project\vega_medium\components\batteries\vega_battery_{b6-10000,b8-12000,b12-16000}.blend`.
- **Workspace exports:** `E:\Drone project\vega_medium\exports\batteries\vega\vega_battery_{b6_10000,b8_12000,b12_16000}.glb`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_battery_b6_10000_standalone.png`, `vega_battery_b8_12000_standalone.png`, `vega_battery_b12_16000_standalone.png`, `vega_battery_family_comparison.png`, `vega_internal_battery_b6_10000.png`, `vega_internal_battery_b8_12000.png`, `vega_internal_battery_b12_16000.png`, `vega_battery_closed_shell_overview.png`, `vega_quad_battery_overview.png`, `vega_hexa_battery_overview.png`, `vega_quad_hexa_battery_overview.png`.
- **License:** original project work; conceptual visual representations only, not validated physical hardware packaging.

## VEGA Internal Electronics Kit and External RC Antenna (project-authored)

- **Assets:** `public/models/electronics/vega/vega_internal_electronics.glb` - one conceptual kit containing separate modular roots: `VegaInternalBay`, `VegaInternal_FC` (Flight Controller), `VegaInternal_GNSS`, `VegaInternal_RCReceiver`, generic `VegaInternal_ESC` (fallback only; selected VEGA V40/V55/V70 load their own ESC GLBs as grouped individual module banks), generic `VegaInternal_Battery` (fallback only; selected VEGA B6/B8/B12 batteries load their own hard-case GLBs), and `VegaExternal_RCAntenna` (compact dark cylindrical antenna, short angled body, rounded protective rubber tip and integrated rear mounting bracket; companion of the required RC receiver, not a selectable catalog item).
- **Source:** original project-authored procedural Blender geometry generated by `E:\Drone project\vega_medium\scripts\build_vega_internal_electronics.py`.
- **Editable Blender source:** `E:\Drone project\vega_medium\components\electronics\vega_internal_electronics.blend`.
- **Workspace export:** `E:\Drone project\vega_medium\exports\electronics\vega_internal_electronics.glb`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_internal_closed_shell.png`, `vega_internal_open_shell.png`, `vega_internal_electronics_top.png`, `vega_internal_electronics_perspective.png`, `vega_external_rc_antenna_closeup.png`, `vega_quad_hexa_internals_comparison.png`.
- **License:** original project work; conceptual visual architecture only. The internal ESC/battery visuals are generic placeholders for the selected catalog records, not new ESC or battery variants, and the layout is not validated for electrical, thermal or mechanical operation.

## VEGA Integrated Front RGB Camera (project-authored)

- **Asset:** `public/models/electronics/vega/vega_rgb_camera.glb` - conceptual compact graphite-black rounded rectangular front-nose RGB camera with central glass lens, subtle metallic lens ring, status LED, integrated side mounting ears/bolts, subtle side trunnion pivot hubs, fasteners and separate `VegaRGB_Camera_LensAnchor` optical anchor pointing along glTF +Z. Runtime head tilts dynamically around the side trunnion pivot (-30° down to +10° up, smooth animation and Auto Tilt sweep).
- **Catalog mapping:** reuses existing `electronics-camera` record (Aster remains optional; VEGA frame-scoped required). No mass, power or voltage specifications are added or changed.
- **Fixed chassis mount bracket:** project-authored procedural Three.js geometry in `src/three/scene/vegaFrontCameraBracket.ts` (`VegaFrontCameraBracket` under `VegaFrontCameraMount`): base flange, rear gasket, lower cradle, side yokes, trunnion pivot pins/caps and fasteners. It projects the camera slightly forward of the nose and stays fixed while the camera head tilts; the Blender QA render script mirrors the same bracket geometry.
- **Source:** original project-authored procedural Blender geometry generated by `E:\Drone project\vega_medium\scripts\build_vega_rgb_camera.py`.
- **Editable Blender source:** `E:\Drone project\vega_medium\components\electronics\vega_rgb_camera.blend`.
- **Workspace export:** `E:\Drone project\vega_medium\exports\electronics\vega_rgb_camera.glb`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_rgb_camera_standalone.png`, `vega_rgb_camera_tilt_range.png`, `vega_rgb_camera_front_closeup.png`, `vega_quad_rgb_camera_front.png`, `vega_hexa_rgb_camera_front.png`, `vega_rgb_camera_open_shell.png`, `vega_standard_vs_coaxial_rgb_camera.png`.
- **License:** original project work; conceptual visual representation only, not validated mechanical, optical or agricultural production hardware. Does not reuse third-party or Aster camera/gimbal geometry.

## VEGA Dedicated Propeller Family (project-authored)

- **Assets:** `public/models/propellers/vega/v240_{cw,ccw}.glb`,
  `v280_{cw,ccw}.glb`, `v300_{cw,ccw}.glb`; conceptual coaxial lower halves
  `public/models/propellers/vega/coaxial/v240_lower_ccw.glb`,
  `v280_lower_ccw.glb`, `v300_lower_ccw.glb`. The removed three-blade
  `v280_tri` assets are kept only as backup under
  `E:\Drone project\vega_medium\backups\removed_vega_three_blade_v280_tri\`.
- **Source:** original project-authored procedural Blender geometry generated by
  `E:\Drone project\vega_medium\scripts\build_vega_propellers.py` (standard
  two-blade family) and `scripts\build_vega_coaxial_props.py` (open-bore lower
  coaxial halves).
- **Editable Blender sources:** `E:\Drone project\vega_medium\components\propellers\vega_prop_{v240,v280,v300}_{cw,ccw}.blend`
  (six active standard files) and `components\propellers\coaxial\vega_coax_prop_{v240,v280,v300}_lower_ccw.blend`
  (three active coaxial lower files) containing editable motor-adapted hub/bearing
  collections, retaining cap (standard only), blades and mounting-anchor objects.
- **Workspace exports:** `E:\Drone project\vega_medium\exports\propellers\` and
  `exports\propellers\coaxial\`.
- **Evidence renders:** `E:\Drone project\vega_medium\renders\vega_propeller_family_updated.png`
  (old/enlarged comparison), `vega_standard_propeller_closeup.png`,
  `vega_coaxial_concept_closeup.png` (updated compact-module visual), `vega_quad_standard.png`,
  `vega_hexa_standard.png`, `vega_quad_coaxial_concept.png`,
  `vega_hexa_coaxial_concept.png`, plus the updated hub/before-after/top/overview renders.
  The coaxial motor redesign evidence is listed in the section above.
- **License:** original project work; no third-party geometry, textures or trademarks are used.
  V240/V280/V300 and the coaxial concept are conceptual project names, not commercial product claims.

## Three.js helpers (MIT)

- **Library:** Three.js `^0.179.1` (already a project dependency)
- **Author / publisher:** three.js authors
- **License:** MIT
- **License URL:** https://github.com/mrdoob/three.js/blob/dev/LICENSE
- **Copyright:** Copyright 2010-2025 three.js authors
- **Helpers used by the workshop:**
  - `three/examples/jsm/environments/RoomEnvironment.js` — neutral room environment
    rendered once through `PMREMGenerator` for subtle metallic/roughness reflections in
    the workshop lighting setup.
  - `three/examples/jsm/geometries/RoundedBoxGeometry.js` — rounded edges for the
    workbench, mat, lamp housing, tray, and tool handles.
  - `three/examples/jsm/controls/OrbitControls.js` — existing orbit controls (unchanged
    orbit and zoom restrictions).

## Functional Demonstration Icons - Lucide (ISC)

- **Icons used:** `camera`, `rotate-3d`, `thermometer`, `radar`, `route`
- **Author / publisher:** Lucide Icons and Contributors
- **Source:** https://lucide.dev/icons/ (static SVGs from `lucide-static`)
- **License:** ISC License
- **License URL:** https://github.com/lucide-icons/lucide/blob/main/LICENSE
- **Copyright:** Copyright (c) 2026 Lucide Icons and Contributors
- **Modifications:** SVG markup in `src/ui/workshopDemoPanel.ts` is inlined,
  resized to 16 px and rendered with `currentColor` stroke; icon paths are unchanged.
- **Commercial use / modification / redistribution:** Allowed under ISC with the
  license notice retained in this file.

## Workshop Ghost Sensor Models

These ghost-only models are loaded only by the translucent workshop ghost preview
and are not part of the drone component catalog, calculations, validator or shipped
Aster/VEGA airframe geometry. The permanent sensor paths checked by the asset tests
(`public/models/electronics/lidar/` and `public/models/electronics/thermal-camera/`)
remain intentionally empty.

### Thermal Camera Ghost - 3DAssets.dev (CC0)

- **Asset:** Thermal Imaging Camera (Fire and Emergency Services)
- **Author / publisher:** 3DAssets.dev (AI-generated model disclosed on the asset page)
- **Source page:** https://3dassets.dev/assets/fire-and-emergency-services-thermal-imaging-camera-d46e21b6
- **Download:** https://cdn.3dassets.dev/assets/29916/v1/model.glb
- **License:** CC0 1.0 Universal (Public Domain Dedication)
- **License URL:** https://creativecommons.org/publicdomain/zero/1.0/
- **Attribution required:** No. Commercial use, modification and redistribution allowed.
- **Project file:** `public/models/workshop/ghosts/thermal_camera.glb`
  (15,456 bytes, SHA-256 `43031e00cd020031e5d77c1f6fe2f2b5d7b8bd43ee1f87458427a4901fe3021f`,
  456 triangles, no textures)
- **Modifications:** centred/scaled in `ghostComponentController.ts` for the payload
  attachment preview and rendered with the shared cyan ghost material.

### 2D LiDAR Scanner Ghost - PX4 Gazebo Models (BSD-3-Clause)

- **Asset:** `lidar_2d_v2` mesh (`LaserRangefinder_02`, from `models/lidar_2d_v2/meshes/lidar_2d_v2.dae`)
- **Author / publisher:** PX4 Autopilot for Drones / PX4 Gazebo Models
- **Source repository:** https://github.com/PX4/PX4-gazebo-models
- **Source mesh:** https://raw.githubusercontent.com/PX4/PX4-gazebo-models/main/models/lidar_2d_v2/meshes/lidar_2d_v2.dae
- **License:** BSD 3-Clause License
- **License URL:** https://github.com/PX4/PX4-gazebo-models/blob/main/LICENSE
- **Project file:** `public/models/workshop/ghosts/lidar_scanner.glb`
  (150,236 bytes, SHA-256 `745fd6ae22d1d0deeada5d33b7d197cdd258cf0e00e4b66657e51c0411880a5c`,
  1,776 triangles, no textures)
- **Modifications:** converted from COLLADA to GLB with a project script, Z-up to
  Y-up and centimetre to metre conversion, extracted positions/normals/indices and
  replaced material with the shared cyan ghost material; scaled/centred for the
  payload attachment preview.
- **License notice:**

```
BSD 3-Clause License

Copyright (c) 2022, PX4 Autopilot for Drones
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Component ghost silhouettes

The translucent component ghosts in `src/three/workshop/ghostComponentController.ts`
reuse existing project component GLB assets from `public/models/` (small motor,
propeller, 4-in-1 ESC, small battery, RGB camera, gimbal) plus the ghost-only
thermal camera and LiDAR models listed above. Procedural fallback silhouettes remain
available if any ghost asset cannot load. Except for the two downloaded ghost models
above, these are first-party project assets covered by the project's asset provenance.
The frame ghost is a procedural Three.js silhouette and does not load or replace any
Aster or VEGA frame model.

- **Multispectral simulation map:** the five VEGA multispectral vegetation condition categories/colours, organic stress regions and scan order are project-authored deterministic procedural content generated in `src/three/demos/vegetationConditionMap.ts`; no third-party multispectral imagery, NDVI data or external dataset is bundled.
