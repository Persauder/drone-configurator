import * as THREE from 'three';

export interface CivilianEnvironment {
  root: THREE.Group;
  humanAnchor: THREE.Group;
  padTop: number;
  targetCenter: THREE.Vector3;
}

interface EnvironmentOptions {
  groundY: number;
  targetX: number;
  targetZ: number;
  facing: number;
}

function standard(color: THREE.ColorRepresentation, roughness = 0.86, metalness = 0.04): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function mark(mesh: THREE.Mesh, thermalBase: number): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.thermalBase = thermalBase;
  return mesh;
}

function box(
  name: string,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
  thermalBase: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.name = name;
  mesh.position.set(...position);
  return mark(mesh, thermalBase);
}

function cylinder(
  name: string,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  position: [number, number, number],
  material: THREE.Material,
  thermalBase: number,
  segments = 14,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    material,
  );
  mesh.name = name;
  mesh.position.set(...position);
  return mark(mesh, thermalBase);
}

function barrier(name: string, x: number, z: number, rotationY: number): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, 0, z);
  group.rotation.y = rotationY;
  const orange = standard(0xe36a1c, 0.72, 0.04);
  const white = standard(0xe7e3d8, 0.78, 0.02);
  const dark = standard(0x3b4249, 0.65, 0.18);
  group.add(cylinder(`${name}_PostLeft`, 0.045, 0.05, 0.92, [-0.82, 0.46, 0], dark, 0.16));
  group.add(cylinder(`${name}_PostRight`, 0.045, 0.05, 0.92, [0.82, 0.46, 0], dark, 0.16));
  for (let index = 0; index < 4; index++) {
    const material = index % 2 === 0 ? orange : white;
    const segment = box(
      `${name}_Rail_${index + 1}`,
      [0.41, 0.13, 0.055],
      [-0.615 + index * 0.41, 0.72, 0],
      material,
      0.16,
    );
    group.add(segment);
  }
  group.add(box(`${name}_FootLeft`, [0.24, 0.05, 0.26], [-0.82, 0.025, 0], dark, 0.20));
  group.add(box(`${name}_FootRight`, [0.24, 0.05, 0.26], [0.82, 0.025, 0], dark, 0.20));
  return group;
}

function trafficCone(name: string, x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, 0, z);
  const orange = standard(0xef6a18, 0.7, 0.02);
  const white = standard(0xf0e9dc, 0.78, 0.02);
  group.add(box(`${name}_Base`, [0.34, 0.045, 0.34], [0, 0.0225, 0], orange, 0.23));
  group.add(mark(new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.5, 14), orange), 0.23));
  group.children[1].position.y = 0.295;
  const band = cylinder(`${name}_Band`, 0.108, 0.12, 0.075, [0, 0.28, 0], white, 0.23);
  group.add(band);
  const cap = mark(new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), orange), 0.23);
  cap.name = `${name}_Tip`;
  cap.position.y = 0.55;
  group.add(cap);
  return group;
}

export function createCivilianEnvironment(options: EnvironmentOptions): CivilianEnvironment {
  const { groundY, targetX, targetZ, facing } = options;
  const root = new THREE.Group();
  root.name = 'ThermalDemoRoot';
  root.position.set(targetX, groundY, targetZ);
  root.rotation.y = facing;

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    standard(0x2b352e, 1, 0),
  );
  ground.name = 'Civilian_Ground';
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.001;
  ground.receiveShadow = true;
  ground.userData.thermalBase = 0.14;
  root.add(ground);

  const concrete = standard(0x777f87, 0.94, 0.02);
  const concreteEdge = standard(0x545d66, 0.92, 0.04);
  root.add(box('Civilian_PadBase', [6.6, 0.08, 4.8], [0, 0.04, 0], concreteEdge, 0.16));
  root.add(box('Civilian_Pad', [6.3, 0.025, 4.5], [0, 0.0875, 0], concrete, 0.17));
  const padTop = 0.10;
  root.add(box('Civilian_PadCurbFront', [6.6, 0.12, 0.12], [0, 0.06, 2.34], concreteEdge, 0.16));
  root.add(box('Civilian_PadCurbBack', [6.6, 0.12, 0.12], [0, 0.06, -2.34], concreteEdge, 0.16));
  root.add(box('Civilian_PadCurbLeft', [0.12, 0.12, 4.8], [-3.24, 0.06, 0], concreteEdge, 0.16));
  root.add(box('Civilian_PadCurbRight', [0.12, 0.12, 4.8], [3.24, 0.06, 0], concreteEdge, 0.16));

  const markingMaterial = new THREE.MeshBasicMaterial({
    color: 0xdfe6e9,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const marking = new THREE.Mesh(new THREE.RingGeometry(1.02, 1.06, 56), markingMaterial);
  marking.name = 'Civilian_InspectionMarking';
  marking.rotation.x = -Math.PI / 2;
  marking.position.y = 0.102;
  marking.userData.thermalBase = 0.18;
  root.add(marking);

  root.add(barrier('Civilian_BarrierLeft', -3.35, 0.25, Math.PI / 2));
  root.add(barrier('Civilian_BarrierRight', 3.35, 0.25, Math.PI / 2));
  root.add(trafficCone('Civilian_ConeLeft', -2.62, 1.92));
  root.add(trafficCone('Civilian_ConeRight', 2.62, 1.92));

  const caseMaterial = standard(0x303e35, 0.72, 0.08);
  const caseDark = standard(0x1e2723, 0.65, 0.12);
  const equipment = new THREE.Group();
  equipment.name = 'Civilian_EquipmentCase';
  equipment.position.set(-2.45, padTop, -1.45);
  equipment.rotation.y = 0.18;
  equipment.add(box('Civilian_CaseBody', [0.62, 0.34, 0.42], [0, 0.17, 0], caseMaterial, 0.24));
  equipment.add(box('Civilian_CaseLid', [0.64, 0.045, 0.44], [0, 0.36, 0], caseDark, 0.24));
  equipment.add(box('Civilian_CaseLatchLeft', [0.05, 0.05, 0.025], [-0.18, 0.27, 0.222], caseDark, 0.24));
  equipment.add(box('Civilian_CaseLatchRight', [0.05, 0.05, 0.025], [0.18, 0.27, 0.222], caseDark, 0.24));
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.014, 8, 18, Math.PI),
    caseDark,
  );
  handle.name = 'Civilian_CaseHandle';
  handle.position.set(0, 0.385, 0);
  handle.rotation.z = Math.PI;
  mark(handle, 0.24);
  equipment.add(handle);
  root.add(equipment);

  const signPost = standard(0x4b555e, 0.72, 0.12);
  const signFace = standard(0xe3e5e2, 0.8, 0.02);
  const signAccent = standard(0xdf6a1c, 0.72, 0.02);
  const sign = new THREE.Group();
  sign.name = 'Civilian_InstructionSign';
  sign.position.set(2.45, padTop, -1.45);
  sign.rotation.y = -0.12;
  sign.add(cylinder('Civilian_SignPost', 0.032, 0.04, 1.15, [0, 0.575, 0], signPost, 0.25));
  sign.add(box('Civilian_SignFace', [0.66, 0.42, 0.035], [0, 1.13, 0], signFace, 0.25));
  sign.add(box('Civilian_SignBorder', [0.7, 0.46, 0.02], [0, 1.13, -0.018], signPost, 0.25));
  sign.add(box('Civilian_SignStripe', [0.52, 0.075, 0.008], [0, 1.04, 0.022], signAccent, 0.25));
  sign.add(box('Civilian_SignMark', [0.18, 0.18, 0.008], [0, 1.19, 0.022], signPost, 0.25));
  root.add(sign);

  const planterMaterial = standard(0x48524a, 0.9, 0.02);
  const hedgeMaterial = standard(0x365c3e, 0.98, 0.0);
  const planter = new THREE.Group();
  planter.name = 'Civilian_Planter';
  planter.position.set(0, 0, -2.25);
  planter.add(box('Civilian_PlanterBox', [3.3, 0.4, 0.52], [0, 0.2, 0], planterMaterial, 0.18));
  planter.add(box('Civilian_Hedge', [3.12, 0.34, 0.4], [0, 0.54, 0], hedgeMaterial, 0.12));
  root.add(planter);

  const wallMaterial = standard(0x515b63, 0.92, 0.03);
  const wallCap = standard(0x717b82, 0.86, 0.04);
  const wall = new THREE.Group();
  wall.name = 'Civilian_BackWall';
  wall.position.set(0, 0, -3.45);
  wall.add(box('Civilian_WallBody', [7.8, 1.28, 0.18], [0, 0.64, 0], wallMaterial, 0.22));
  wall.add(box('Civilian_WallCap', [7.94, 0.07, 0.26], [0, 1.31, 0], wallCap, 0.23));
  for (let index = 0; index < 5; index++) {
    wall.add(box(
      `Civilian_WallPanel_${index + 1}`,
      [0.04, 0.92, 0.02],
      [-2.8 + index * 1.4, 0.64, 0.1],
      wallCap,
      0.23,
    ));
  }
  root.add(wall);

  // Warm key + cool fill. The warm key prevents the source skin texture from
  // reading as washed-out under the configurator's cool hemisphere light.
  const key = new THREE.DirectionalLight(0xffe1c4, 2.8);
  key.name = 'Civilian_KeyLight';
  key.position.set(-3.4, 5.8, 3.2);
  key.target.position.set(0, 0.9, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 18;
  key.shadow.bias = -0.0005;
  root.add(key);
  root.add(key.target);

  const fill = new THREE.DirectionalLight(0xbcd7ff, 1.05);
  fill.name = 'Civilian_FillLight';
  fill.position.set(4.2, 3.4, -1.8);
  fill.target.position.set(0, 0.9, 0);
  root.add(fill);
  root.add(fill.target);

  const rim = new THREE.DirectionalLight(0xffd9ae, 0.8);
  rim.name = 'Civilian_RimLight';
  rim.position.set(0.5, 3.2, -4.2);
  rim.target.position.set(0, 1.1, 0);
  root.add(rim);
  root.add(rim.target);

  const humanAnchor = new THREE.Group();
  humanAnchor.name = 'Thermal_Target';
  humanAnchor.position.set(0, padTop, 0);
  root.add(humanAnchor);

  const targetCenter = new THREE.Vector3(
    targetX,
    groundY + padTop + 1.04,
    targetZ,
  );

  return { root, humanAnchor, padTop, targetCenter };
}
