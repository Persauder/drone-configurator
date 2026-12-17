import * as THREE from 'three';

const errors=[];
window.addEventListener('error',e=>errors.push(e.message));
window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const warn=console.warn,error=console.error;
console.warn=(...a)=>{errors.push(a.join(' '));warn(...a);};
console.error=(...a)=>{errors.push(a.join(' '));error(...a);};
const check=(v,m)=>{if(!v)throw new Error(m);};
const stage=m=>{document.querySelector('#smoke-result').textContent=`RUNNING: ${m}`;};
const select=(id,value)=>{const o=document.getElementById(id);o.value=value;o.dispatchEvent(new Event('change',{bubbles:true}));};
const esc=frame=>frame.getObjectByName('SmallQuad_ESC_4in1');
const oldNodes=frame=>[1,2,3,4].some(i=>frame.getObjectByName(`SmallQuad_ESC_0${i}`)
  ||frame.getObjectByName(`SmallQuad_ESCMount_0${i}`));
const pixels=viewer=>{
  const target=new THREE.WebGLRenderTarget(384,384);
  viewer.renderer.setRenderTarget(target);viewer.renderer.render(viewer.scene,viewer.camera);
  const out=new Uint8Array(384*384*4);
  viewer.renderer.readRenderTargetPixels(target,0,0,384,384,out);
  viewer.renderer.setRenderTarget(null);target.dispose();return out;
};
const pixelChange=(a,b)=>a.reduce((n,v,i)=>n+(Math.abs(v-b[i])>10?1:0),0);
try{
  const {droneView}=await import('/src/main.ts');
  await droneView.modelReady;
  stage('frame assembles without ESC geometry');
  select('frame','frame-aster-450');
  let frame=await droneView.modelReady;
  check(droneView.selectionAnimationPhase==='frame','frame assembly begins');
  check(frame.getObjectByName('SmallQuad_ESCMount'),'one ESCMount exists in the new front bay');
  check(!oldNodes(frame),'no four-arm ESC anchors or roots exist');
  check(!esc(frame),'no ESC before selection');
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  check(droneView.selectionAnimationPhase==='idle'&&!esc(frame),'completed frame remains ESC-free');

  stage('Aster 450 exposes only the V25/V35/V45 central ESC family');
  const escSelect=document.getElementById('esc');
  const visibleEscIds=()=>[...escSelect.options]
    .filter(option=>option.value&&!option.hidden).map(option=>option.value);
  check(JSON.stringify(visibleEscIds())===JSON.stringify(['esc-v25','esc-v35','esc-v45']),
    `Aster ESC filter: ${JSON.stringify(visibleEscIds())}`);
  for(const id of ['esc-v40','esc-v55','esc-v70','esc-v90','esc-v110']){
    check([...escSelect.options].find(option=>option.value===id)?.hidden,`${id} hidden on Aster 450`);
  }
  document.getElementById('esc-trigger').click();
  const menuEscIds=[...document.querySelectorAll('.custom-select-menu .custom-select-option')]
    .map(item=>item.dataset.value).filter(Boolean);
  document.getElementById('esc-trigger').click();
  check(JSON.stringify(menuEscIds)===JSON.stringify(['esc-v25','esc-v35','esc-v45']),
    `custom ESC menu exposes only the family: ${JSON.stringify(menuEscIds)}`);
  select('esc','esc-v40');await droneView.escReady;
  check(!esc(frame)&&escSelect.value==='','hidden individual ESC cannot remain selected on Aster 450');

  stage('one central ESC slides into the chassis');
  const previousCamera=droneView.camera.position.clone();
  const topPlate=frame.getObjectByName('SmallQuad_TopPlate');
  const previousPlateMaterial=topPlate.material;
  select('esc','esc-v25');await droneView.escReady;
  check(droneView.selectionAnimationPhase==='esc','ESC-only motion begins');
  const root=esc(frame),mount=frame.getObjectByName('SmallQuad_ESCMount');
  check(root?.parent===mount,'one ESC is parented to the new front mount');
  check(frame.getObjectsByProperty('name','SmallQuad_ESC_4in1').length===1,'exactly one ESC root exists');
  check(!oldNodes(frame),'no arm-mounted ESCs appear');
  frame.updateMatrixWorld(true);
  const center=frame.getWorldPosition(new THREE.Vector3());
  const mountWorld=mount.getWorldPosition(new THREE.Vector3());
  const antenna=frame.getObjectByName('SmallQuad_AntennaMount').getWorldPosition(new THREE.Vector3());
  const cameraMount=frame.getObjectByName('SmallQuad_CameraMount').getWorldPosition(new THREE.Vector3());
  const antennaDirection=antenna.clone().sub(cameraMount).normalize();
  const shifted=mountWorld.clone().sub(center);
  check(mountWorld.y<0.025,'ESC mount sits in the lower internal bay');
  check(Math.abs(mountWorld.z)<0.04,'ESC mount is lower-central');
  check(shifted.y<0.025,'ESC is not raised onto the external deck');
  check(Math.abs(mount.position.x)<1e-6
    &&Math.abs(mount.position.y-0.012)<1e-6
    &&Math.abs(mount.position.z-0.026)<1e-6,
    `ESC mount uses the lower-central transform (${mount.position.toArray()})`);
  check(Math.abs(mount.quaternion.y)<1e-6&&Math.abs(mount.quaternion.w-1)<1e-6,
    'ESC mount stays upright; the child model carries the quarter-turn');
  const visual=root.getObjectByName('SelectedEscVisual_4in1');
  check(visual&&Math.abs(visual.rotation.y+Math.PI/2)<1e-6,
    `installed ESC quarter-turn is -90 degrees (${visual?.rotation.y})`);
  check(visual.getObjectByName('SmallESC_V25'),'V25 geometry sits under the rotated visual');
  const power=root.getObjectByName('SmallESC_Power_Positive');
  check(power,'ESC power anchor exists');
  const batteryMountWorld=frame.getObjectByName('SmallQuad_BatteryMount')
    .getWorldPosition(new THREE.Vector3());
  const batteryMountLocal=frame.worldToLocal(batteryMountWorld.clone());
  check(batteryMountLocal.y>0.03&&Math.abs(batteryMountLocal.z)<0.01,
    `battery mount is the top tray mount (${batteryMountLocal.toArray()})`);
  const start=root.position.clone();
  check(Math.abs(start.z)>.004&&root.scale.x<.95,'first visible ESC pose has the presentation offset and scale');
  const before=pixels(droneView);
  droneView.seekSelectionAnimation(droneView.escSelectionDuration*.5);
  const middle=root.position.clone();
  check(middle.z<start.z-.001&&middle.z>0,'central ESC visibly settles between start and final');
  check(!frame.getObjectByName('SmallQuad_Motor_01')&&!frame.getObjectByName('SmallQuad_Propeller_01'),
    'ESC clip stays motor- and propeller-free');
  const changedPixels=pixelChange(before,pixels(droneView));
  check(changedPixels>20,`ESC installation changes rendered pixels (${changedPixels})`);
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  check(root.position.length()<1e-5&&Math.abs(root.scale.x-1)<1e-5&&droneView.selectionAnimationPhase==='idle','central ESC seats at mount');
  check(droneView.camera.position.distanceTo(previousCamera)<1e-5
    &&topPlate.material===previousPlateMaterial,'ESC inspection view and plate material restore after seating');
  frame.updateMatrixWorld(true);
  check(root.getWorldPosition(new THREE.Vector3()).distanceTo(mount.getWorldPosition(new THREE.Vector3()))<1e-6,
    'ESC final origin matches central mount');
  check(root.getObjectByName('SmallESC_Mount')
    &&root.getObjectByName('SmallESC_Power_Positive')
    &&[1,2,3,4].every(i=>[...'ABC'].every(p=>root.getObjectByName(`SmallESC_Motor0${i}_Phase_${p}`))),
    'mount, power and twelve motor-phase anchors survive');

  stage('other selections leave the central ESC installed');
  select('battery','battery-b4-4000');
  await droneView.batteryReady;
  check(esc(frame)===root&&droneView.selectionAnimationPhase==='battery','battery change does not replay ESC');
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  select('motor','motor-m2216');await droneView.motorReady;
  check(esc(frame)===root&&droneView.selectionAnimationPhase==='motor','motors install without replaying ESC');
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  const escHint=document.getElementById('esc-hint');
  check(!escHint.hidden&&escHint.textContent.includes('V25'),
    `smallest suitable ESC hint: ${escHint.textContent}`);
  select('propeller','propeller-p9045');await droneView.propellerReady;
  check(esc(frame)===root&&droneView.selectionAnimationPhase==='propeller','propellers install without replaying ESC');
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  select('esc','');await droneView.escReady;
  check(!esc(frame),'clearing ESC removes it');
  check(frame.getObjectByName('SmallQuad_Motor_01')&&frame.getObjectByName('SmallQuad_Propeller_01'),
    'motor and propeller remain after ESC clear');
  const stale=droneView.setSelectedEsc('esc-v25');
  const clear=droneView.setSelectedEsc(undefined);
  await Promise.all([stale,clear]);
  check(!esc(frame),'rapid clear prevents a stale ESC');
  select('esc','esc-v25');await droneView.escReady;
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  stage('ESC family swaps V25 -> V35 -> V45 with distinct geometry');
  const v25Root=esc(frame);
  const v25Model=v25Root.getObjectByName('SmallESC_V25');
  check(v25Model,'V25 model root is present');
  const v25Size=new THREE.Box3().setFromObject(v25Root).getSize(new THREE.Vector3());
  select('esc','esc-v35');await droneView.escReady;
  check(droneView.selectionAnimationPhase==='esc','V35 selection starts only the ESC stage');
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  const v35Root=esc(frame);
  const v35Model=v35Root?.getObjectByName('SmallESC_V35');
  check(v35Root&&frame.getObjectsByProperty('name','SmallQuad_ESC_4in1').length===1,
    'V35 leaves exactly one central ESC');
  check(v35Model&&!v35Root.getObjectByName('SmallESC_V25')&&!v35Root.getObjectByName('SmallESC_V45'),
    'V35 replaces V25 geometry instead of reusing it');
  const v35Size=new THREE.Box3().setFromObject(v35Root).getSize(new THREE.Vector3());
  check(v35Size.y<v25Size.y-.001,'V35 is physically thinner than V25');
  check(['SmallESC_Mount','SmallESC_Power_Positive','SmallESC_Power_Negative',
    ...[1,2,3,4].flatMap(i=>[...'ABC'].map(p=>`SmallESC_Motor0${i}_Phase_${p}`))]
    .every(name=>v35Root.getObjectByName(name)),'V35 keeps the shared ESC anchor contract');
  select('esc','esc-v45');await droneView.escReady;
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  const v45Root=esc(frame);
  const v45Model=v45Root?.getObjectByName('SmallESC_V45');
  check(v45Root&&frame.getObjectsByProperty('name','SmallQuad_ESC_4in1').length===1,
    'V45 leaves exactly one central ESC');
  check(v45Model&&!v45Root.getObjectByName('SmallESC_V25')&&!v45Root.getObjectByName('SmallESC_V35'),
    'V45 replaces the previous ESC geometry');
  const v45Size=new THREE.Box3().setFromObject(v45Root).getSize(new THREE.Vector3());
  check(v45Size.y<v35Size.y-.0005,'V45 is the lowest-profile tier');
  stage('rapid V25 -> V45 switching leaves one current ESC');
  const first=droneView.setSelectedEsc('esc-v25');
  const second=droneView.setSelectedEsc('esc-v45');
  await Promise.all([first,second]);
  await droneView.escReady;
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  const finalEsc=esc(frame);
  check(frame.getObjectsByProperty('name','SmallQuad_ESC_4in1').length===1,
    'rapid switching leaves exactly one ESC root');
  check(finalEsc&&finalEsc.getObjectByName('SmallESC_V45')
    &&!finalEsc.getObjectByName('SmallESC_V25')&&!finalEsc.getObjectByName('SmallESC_V35'),
    'rapid switching leaves only the final V45 geometry');
  select('frame','frame-aster-680');await droneView.modelReady;
  check(frame.parent===null&&!droneView.scene.getObjectByName('SmallQuad_ESC_4in1'),
    'frame switch cancels and removes the front-bay ESC');
  check(visibleEscIds().length===8,'leaving Aster 450 restores the full ESC catalog');
  check(escHint.hidden,'ESC tier hint is Aster-specific and hides on another frame');

  stage('preselected stages remain separate');
  select('frame','frame-aster-450');frame=await droneView.modelReady;
  select('motor','motor-m2216');
  check(droneView.selectionAnimationPhase==='frame'&&!esc(frame)
    &&!frame.getObjectByName('SmallQuad_Motor_01')&&!frame.getObjectByName('SmallQuad_Propeller_01'),
    'frame stage has no ESC, motor or propeller');
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await droneView.escReady;
  check(droneView.selectionAnimationPhase==='esc'&&esc(frame)
    &&!frame.getObjectByName('SmallQuad_Motor_01'),'one ESC stage precedes motors');
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  await droneView.batteryReady;
  check(droneView.selectionAnimationPhase==='battery'&&frame.getObjectByName('SmallQuad_Battery')
    &&!frame.getObjectByName('SmallQuad_Motor_01'),'battery stage follows ESC');
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  await droneView.motorReady;
  check(droneView.selectionAnimationPhase==='motor'&&frame.getObjectByName('SmallQuad_Motor_01')
    &&!frame.getObjectByName('SmallQuad_Propeller_01'),'motor stage follows ESC');
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propellerReady;
  check(droneView.selectionAnimationPhase==='propeller'&&frame.getObjectByName('SmallQuad_Propeller_01'),
    'propellers follow motors');
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(!oldNodes(frame)&&frame.getObjectsByProperty('name','SmallQuad_ESC_4in1').length===1,
    'final quad has exactly one ESC module');
  check(errors.length===0,`browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent=`PASS: frame without ESC; Aster 450 shows exactly V25/V35/V45 and rejects hidden individual ESCs; one central ESC visibly inserts into the lower internal bay (${droneView.escSelectionDuration.toFixed(2)} s); all tiers carry the same -90 degree horizontal quarter-turn; V25 -> V35 -> V45 swap distinct thinner models with the shared mount/power/12-phase anchors; rapid switching leaves exactly one final ESC; battery tray remains on the top deck; zero arm ESCs; independent motor/propeller stages; clear, race and frame cancellation; no browser errors`;
}catch(e){document.querySelector('#smoke-result').textContent=`FAIL: ${e.stack??e}; browser errors: ${errors.join('; ')}`;}
finally{console.warn=warn;console.error=error;}
