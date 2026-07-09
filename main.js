import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { gsap } from 'gsap';

// --- 기본 설정 ---
let scene, camera, renderer, controls;
let particles = null;
const clock = new THREE.Clock();
const PARTICLE_COUNT = 50000;
const NORM_RADIUS = 13; // 모든 오브젝트를 동일한 크기로 정규화

// --- 상태 관리 ---
let isPaused = false;
let isViewerMode = false;
let animationSpeed = 0.35;
let gsapAnimation = null;
let currentObjectId = 'tooth';
let currentText = 'DENTAL';
let cycleTimer = null;
let isReady = false;
const mouse = new THREE.Vector2(-100, -100);
const raycaster = new THREE.Raycaster();
let interactionPlane;

// --- 임시 벡터 ---
const tempVec3 = new THREE.Vector3();
const tempMousePoint = new THREE.Vector3(-1000, -1000, -1000);
const tempTargetPos = new THREE.Vector3();
const tempRandomPos = new THREE.Vector3();
const tempCurrentVel = new THREE.Vector3();
const tempRepulsionForce = new THREE.Vector3();
const tempTargetForce = new THREE.Vector3();

// --- 오브젝트 라이브러리 ---
const OBJECTS = [
    { id: 'tooth',     name: '🦷 치아',  type: 'obj', url: './models/teeth.obj' },
    { id: 'sphere',    name: '⚪ 구',    type: 'geo', make: () => new THREE.SphereGeometry(1, 72, 48) },
    { id: 'torusknot', name: '🪢 매듭',  type: 'geo', make: () => new THREE.TorusKnotGeometry(0.9, 0.32, 256, 36) },
    { id: 'torus',     name: '🍩 도넛',  type: 'geo', make: () => new THREE.TorusGeometry(0.95, 0.38, 40, 160) },
    { id: 'box',       name: '⬛ 큐브',  type: 'geo', make: () => new THREE.BoxGeometry(1.5, 1.5, 1.5, 26, 26, 26) },
    { id: 'heart',     name: '❤️ 하트',  type: 'geo', make: makeHeartGeometry },
    { id: 'spiral',    name: '🌌 은하',  type: 'pts', make: makeGalaxyPoints },
    { id: 'dna',       name: '🧬 DNA',   type: 'pts', make: makeDNAPoints },
    { id: 'text',      name: '🔤 텍스트', type: 'text' },
];
const objectCache = {}; // id -> Float32Array (텍스트는 캐시하지 않음)

// --- UI 요소 ---
const colorPicker = document.getElementById('colorPicker');
const sizeSlider = document.getElementById('sizeSlider');
const toothScaleSlider = document.getElementById('toothScaleSlider');
const speedSlider = document.getElementById('speedSlider');
const speedControl = document.getElementById('speedControl');
const pauseBtn = document.getElementById('pauseBtn');
const resetBtn = document.getElementById('resetBtn');
const actionControls = document.getElementById('actionControls');
const helpBtn = document.getElementById('helpBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const manualModal = document.getElementById('manualModal');
const langEnBtn = document.getElementById('langEnBtn');
const langKoBtn = document.getElementById('langKoBtn');
const manualEn = document.getElementById('manualEn');
const manualKo = document.getElementById('manualKo');

// --- 새 UI 요소 ---
const objectSelect = document.getElementById('objectSelect');
const textInputGroup = document.getElementById('textInputGroup');
const textInput = document.getElementById('textInput');
const textApplyBtn = document.getElementById('textApplyBtn');
const shareBtn = document.getElementById('shareBtn');
const snapshotBtn = document.getElementById('snapshotBtn');
const cycleBtn = document.getElementById('cycleBtn');
const toastEl = document.getElementById('toast');
const loader = document.getElementById('loader');

// --- 반응형 메뉴 UI 요소 ---
const menuBtn = document.getElementById('menuBtn');
const closeMenuBtn = document.getElementById('closeMenuBtn');
const controlsPanel = document.getElementById('controlsPanel');

// =========================================================================
//  절차적 지오메트리 / 포인트 생성기
// =========================================================================
function makeHeartGeometry() {
    const s = new THREE.Shape();
    s.moveTo(0, 0.5);
    s.bezierCurveTo(0, 0.5, -0.1, 1, -0.6, 1);
    s.bezierCurveTo(-1.25, 1, -1.25, 0.175, -1.25, 0.175);
    s.bezierCurveTo(-1.25, -0.325, -0.7, -0.885, 0, -1.25);
    s.bezierCurveTo(0.7, -0.885, 1.25, -0.325, 1.25, 0.175);
    s.bezierCurveTo(1.25, 0.175, 1.25, 1, 0.6, 1);
    s.bezierCurveTo(0.1, 1, 0, 0.5, 0, 0.5);
    const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.55, bevelEnabled: true, bevelSegments: 6,
        bevelSize: 0.14, bevelThickness: 0.14, steps: 2,
    });
    geo.center();
    return geo;
}

function makeGalaxyPoints(count) {
    const arr = new Float32Array(count * 3);
    const arms = 4;
    for (let i = 0; i < count; i++) {
        const r = Math.pow(Math.random(), 0.55);
        const arm = (i % arms) / arms * Math.PI * 2;
        const angle = arm + r * 5.5;
        const spread = (Math.random() - 0.5) * 0.5 * (1 - r * 0.5);
        arr[i * 3]     = Math.cos(angle + spread) * r;
        arr[i * 3 + 1] = (Math.random() - 0.5) * 0.14 * (1 - r * 0.6);
        arr[i * 3 + 2] = Math.sin(angle + spread) * r;
    }
    return arr;
}

function makeDNAPoints(count) {
    const arr = new Float32Array(count * 3);
    const turns = 3, height = 2.4, radius = 0.62;
    for (let i = 0; i < count; i++) {
        const t = Math.random();
        const y = (t - 0.5) * height;
        const angle = t * Math.PI * 2 * turns;
        const kind = Math.random();
        let x, z;
        if (kind < 0.42) {
            x = Math.cos(angle) * radius; z = Math.sin(angle) * radius;
        } else if (kind < 0.84) {
            x = Math.cos(angle + Math.PI) * radius; z = Math.sin(angle + Math.PI) * radius;
        } else {
            const u = Math.random();
            const ax = Math.cos(angle) * radius, az = Math.sin(angle) * radius;
            const bx = Math.cos(angle + Math.PI) * radius, bz = Math.sin(angle + Math.PI) * radius;
            x = ax + (bx - ax) * u; z = az + (bz - az) * u;
        }
        arr[i * 3]     = x + (Math.random() - 0.5) * 0.03;
        arr[i * 3 + 1] = y + (Math.random() - 0.5) * 0.03;
        arr[i * 3 + 2] = z + (Math.random() - 0.5) * 0.03;
    }
    return arr;
}

function makeTextPoints(str, count) {
    str = (str || 'DENTAL').slice(0, 20) || 'DENTAL';
    const cvs = document.createElement('canvas');
    const c = cvs.getContext('2d');
    const fs = 200;
    const font = `900 ${fs}px 'Noto Sans KR', system-ui, sans-serif`;
    c.font = font;
    const w = Math.max(80, Math.ceil(c.measureText(str).width) + 40);
    const h = Math.ceil(fs * 1.6);
    cvs.width = w; cvs.height = h;
    c.font = font; c.fillStyle = '#fff';
    c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillText(str, w / 2, h / 2);
    const data = c.getImageData(0, 0, w, h).data;
    const pix = [];
    for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
            if (data[(y * w + x) * 4 + 3] > 128) pix.push([x, y]);
        }
    }
    const arr = new Float32Array(count * 3);
    if (pix.length === 0) return makeGalaxyPoints(count); // 폴백
    for (let i = 0; i < count; i++) {
        const p = pix[(Math.random() * pix.length) | 0];
        arr[i * 3]     = (p[0] + (Math.random() - 0.5) * 2) - w / 2;
        arr[i * 3 + 1] = -((p[1] + (Math.random() - 0.5) * 2) - h / 2);
        arr[i * 3 + 2] = (Math.random() - 0.5) * 10;
    }
    return arr;
}

// 메시 표면을 파티클 좌표로 샘플링
function sampleGeometry(geo, count) {
    const mesh = new THREE.Mesh(geo);
    const sampler = new MeshSurfaceSampler(mesh).build();
    const arr = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
        sampler.sample(v);
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
    }
    return arr;
}

// 포인트 클라우드를 중심 정렬 + 균일 크기로 정규화 (in place)
function normalizePoints(arr, count, radius) {
    let minx = Infinity, miny = Infinity, minz = Infinity;
    let maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (let i = 0; i < count; i++) {
        const x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
        if (x < minx) minx = x; if (y < miny) miny = y; if (z < minz) minz = z;
        if (x > maxx) maxx = x; if (y > maxy) maxy = y; if (z > maxz) maxz = z;
    }
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, cz = (minz + maxz) / 2;
    let maxd = 1e-6;
    for (let i = 0; i < count; i++) {
        const dx = arr[i * 3] - cx, dy = arr[i * 3 + 1] - cy, dz = arr[i * 3 + 2] - cz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > maxd) maxd = d;
    }
    const s = radius / maxd;
    for (let i = 0; i < count; i++) {
        arr[i * 3] = (arr[i * 3] - cx) * s;
        arr[i * 3 + 1] = (arr[i * 3 + 1] - cy) * s;
        arr[i * 3 + 2] = (arr[i * 3 + 2] - cz) * s;
    }
}

function loadOBJGeometry(url) {
    return new Promise((resolve, reject) => {
        new OBJLoader().load(url, (object) => {
            let geo = null;
            object.traverse((child) => { if (child.isMesh && !geo) geo = child.geometry; });
            if (!geo) { reject(new Error('OBJ에서 메시를 찾을 수 없습니다.')); return; }
            geo.center();
            resolve(geo);
        }, undefined, reject);
    });
}

// 오브젝트 → 정규화된 타깃 좌표 배열
async function getTargets(obj) {
    if (obj.type !== 'text' && objectCache[obj.id]) return objectCache[obj.id];

    let arr;
    if (obj.type === 'obj') {
        const geo = await loadOBJGeometry(obj.url);
        arr = sampleGeometry(geo, PARTICLE_COUNT);
    } else if (obj.type === 'geo') {
        const geo = obj.make();
        arr = sampleGeometry(geo, PARTICLE_COUNT);
        geo.dispose();
    } else if (obj.type === 'pts') {
        arr = obj.make(PARTICLE_COUNT);
    } else { // text
        arr = makeTextPoints(currentText, PARTICLE_COUNT);
    }
    normalizePoints(arr, PARTICLE_COUNT, NORM_RADIUS);
    if (obj.type !== 'text') objectCache[obj.id] = arr;
    return arr;
}

// =========================================================================
//  초기화
// =========================================================================
function init() {
    populateObjectSelect();
    const state = parseHash();
    applyStateToUI(state);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111827);

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
    camera.position.set(0, 5, 40);

    const container = document.getElementById('container');
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const pointLight = new THREE.PointLight(0xffffff, 0.7);
    pointLight.position.set(10, 20, 30);
    scene.add(pointLight);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.5;
    controls.minDistance = 5;
    controls.maxDistance = 200;

    const planeGeometry = new THREE.PlaneGeometry(200, 200);
    interactionPlane = new THREE.Mesh(planeGeometry, new THREE.MeshBasicMaterial({ visible: false }));
    interactionPlane.lookAt(camera.position);
    scene.add(interactionPlane);

    const animationModeBtn = document.getElementById('animationModeBtn');
    const viewerModeBtn = document.getElementById('viewerModeBtn');
    const colorPreset1 = document.getElementById('colorPreset1');
    const colorPreset2 = document.getElementById('colorPreset2');
    const colorPreset3 = document.getElementById('colorPreset3');

    // 이벤트 리스너
    window.addEventListener('resize', onWindowResize, false);
    window.addEventListener('mousemove', onMouseMove, false);
    window.addEventListener('touchmove', onTouchMove, false);
    window.addEventListener('touchend', onTouchEnd, false);
    window.addEventListener('wheel', onMouseWheel, false);
    animationModeBtn.addEventListener('click', () => { setMode(false); updateHash(); });
    viewerModeBtn.addEventListener('click', () => { setMode(true); updateHash(); });
    colorPicker.addEventListener('input', (e) => { setParticleColor(e.target.value); updateHash(); });
    colorPreset1.addEventListener('click', () => { setParticleColor('#00bcd4'); updateHash(); });
    colorPreset2.addEventListener('click', () => { setParticleColor('#e91e63'); updateHash(); });
    colorPreset3.addEventListener('click', () => { setParticleColor('#ffc107'); updateHash(); });
    sizeSlider.addEventListener('input', (e) => {
        if (particles) particles.material.size = parseFloat(e.target.value);
        updateHash();
    });
    toothScaleSlider.addEventListener('input', (e) => {
        const scale = parseFloat(e.target.value);
        if (particles) {
            particles.scale.set(scale, scale, scale);
            fitCameraToModel();
        }
        updateHash();
    });
    speedSlider.addEventListener('input', (e) => { animationSpeed = parseFloat(e.target.value); updateHash(); });
    pauseBtn.addEventListener('click', togglePause);
    resetBtn.addEventListener('click', resetAnimation);

    // 오브젝트 전환
    objectSelect.addEventListener('change', (e) => switchObject(e.target.value));
    textApplyBtn.addEventListener('click', () => {
        currentText = textInput.value.trim() || 'DENTAL';
        switchObject('text');
    });
    textInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { currentText = textInput.value.trim() || 'DENTAL'; switchObject('text'); }
    });

    // 공유 / 저장 / 자동순환
    shareBtn.addEventListener('click', shareLink);
    snapshotBtn.addEventListener('click', saveSnapshot);
    cycleBtn.addEventListener('click', toggleCycle);

    // 뷰포인트 버튼
    document.getElementById('frontViewBtn').addEventListener('click', () => setCameraView('front'));
    document.getElementById('sideViewBtn').addEventListener('click', () => setCameraView('side'));
    document.getElementById('topViewBtn').addEventListener('click', () => setCameraView('top'));
    document.getElementById('bottomViewBtn').addEventListener('click', () => setCameraView('bottom'));
    document.getElementById('fitViewBtn').addEventListener('click', fitCameraToModel);

    // 매뉴얼
    helpBtn.addEventListener('click', () => manualModal.classList.remove('hidden'));
    closeModalBtn.addEventListener('click', () => manualModal.classList.add('hidden'));
    manualModal.addEventListener('click', (e) => { if (e.target === manualModal) manualModal.classList.add('hidden'); });
    langEnBtn.addEventListener('click', () => switchLanguage('en'));
    langKoBtn.addEventListener('click', () => switchLanguage('ko'));

    // 반응형 메뉴
    menuBtn.addEventListener('click', () => controlsPanel.classList.remove('translate-x-full'));
    closeMenuBtn.addEventListener('click', () => controlsPanel.classList.add('translate-x-full'));

    bootstrap(state);
}

function populateObjectSelect() {
    OBJECTS.forEach((o) => {
        const opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.name;
        objectSelect.appendChild(opt);
    });
}

// --- 최초 로드 ---
async function bootstrap(state) {
    const obj = OBJECTS.find((o) => o.id === currentObjectId) || OBJECTS[0];
    updateTextGroup(obj.id);
    try {
        const targets = await getTargets(obj);
        createParticleSystem(targets);

        // 상태 적용
        setParticleColor(state.color || colorPicker.value);
        particles.material.size = parseFloat(sizeSlider.value);
        const sc = parseFloat(toothScaleSlider.value);
        particles.scale.set(sc, sc, sc);

        fitCameraToModel();
        setMode(state.mode === 'view');
        objectSelect.value = currentObjectId;
        isReady = true;
        hideLoader();
        animate();
    } catch (err) {
        console.error(err);
        if (loader) loader.querySelector('p').textContent = '로드 실패: ' + err.message;
    }
}

// --- 파티클 시스템 생성 ---
function createParticleSystem(targets) {
    const particlesGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const targetPositions = new Float32Array(targets); // copy
    const randomPositions = new Float32Array(PARTICLE_COUNT * 3);
    const velocities = new Float32Array(PARTICLE_COUNT * 3).fill(0);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const radius = 30 + Math.random() * 30;
        const phi = Math.random() * Math.PI * 2;
        const theta = Math.random() * Math.PI;
        randomPositions[i3]     = radius * Math.sin(theta) * Math.cos(phi);
        randomPositions[i3 + 1] = radius * Math.sin(theta) * Math.sin(phi);
        randomPositions[i3 + 2] = radius * Math.cos(theta);

        positions[i3]     = targetPositions[i3];
        positions[i3 + 1] = targetPositions[i3 + 1];
        positions[i3 + 2] = targetPositions[i3 + 2];
    }

    particlesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particlesGeometry.setAttribute('targetPosition', new THREE.BufferAttribute(targetPositions, 3));
    particlesGeometry.setAttribute('randomPosition', new THREE.BufferAttribute(randomPositions, 3));
    particlesGeometry.setAttribute('velocity', new THREE.BufferAttribute(velocities, 3));

    const particlesMaterial = new THREE.PointsMaterial({
        color: new THREE.Color(colorPicker.value),
        size: parseFloat(sizeSlider.value),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
    });

    particles = new THREE.Points(particlesGeometry, particlesMaterial);
    scene.add(particles);
}

// --- 오브젝트 전환 (모핑) ---
async function switchObject(id) {
    const obj = OBJECTS.find((o) => o.id === id);
    if (!obj || !particles) return;
    currentObjectId = id;
    objectSelect.value = id;
    updateTextGroup(id);
    showLoader(true);
    try {
        const targets = await getTargets(obj);
        applyTargets(targets);
        updateHash();
    } catch (err) {
        console.error(err);
        toast('오브젝트 로드 실패');
    } finally {
        hideLoader();
    }
}

function applyTargets(targets) {
    const tAttr = particles.geometry.attributes.targetPosition;
    tAttr.array.set(targets);
    tAttr.needsUpdate = true;

    if (isViewerMode) {
        if (gsapAnimation) gsapAnimation.kill();
        gsapAnimation = gsap.to(particles.geometry.attributes.position.array, {
            duration: 1.6,
            ease: 'power3.inOut',
            endArray: targets,
            onUpdate: () => { particles.geometry.attributes.position.needsUpdate = true; },
        });
    }
    // 애니메이션 모드에서는 targetPosition만 바뀌면 파티클이 자연스럽게 흘러 재조립됨
}

// --- 애니메이션 루프 ---
function animate() {
    requestAnimationFrame(animate);
    const elapsedTime = clock.getElapsedTime();
    const deltaTime = clock.getDelta();

    if (isPaused || isViewerMode) {
        controls.update();
        renderer.render(scene, camera);
        return;
    }

    if (particles) {
        const progress = (Math.sin(elapsedTime * animationSpeed) + 1) / 2;
        const positions = particles.geometry.attributes.position;
        const targets = particles.geometry.attributes.targetPosition;
        const randoms = particles.geometry.attributes.randomPosition;
        const velocities = particles.geometry.attributes.velocity;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObject(interactionPlane);
        if (intersects.length > 0) {
            tempMousePoint.copy(intersects[0].point);
        } else {
            tempMousePoint.set(-1000, -1000, -1000);
        }

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const currentPos = tempVec3.fromBufferAttribute(positions, i);
            tempTargetPos.fromBufferAttribute(targets, i);
            tempRandomPos.fromBufferAttribute(randoms, i);
            tempCurrentVel.fromBufferAttribute(velocities, i);

            const lerpTarget = tempTargetPos.lerpVectors(tempTargetPos, tempRandomPos, progress);

            const distance = currentPos.distanceTo(tempMousePoint);
            tempRepulsionForce.set(0, 0, 0);
            if (distance < 5) {
                const repulsionStrength = (1 - (distance / 5)) * 10;
                tempRepulsionForce.subVectors(currentPos, tempMousePoint).normalize().multiplyScalar(repulsionStrength);
            }

            tempTargetForce.subVectors(lerpTarget, currentPos).multiplyScalar(0.01);
            tempCurrentVel.add(tempTargetForce);
            tempCurrentVel.add(tempRepulsionForce.multiplyScalar(deltaTime));
            tempCurrentVel.multiplyScalar(0.94);

            currentPos.add(tempCurrentVel);

            positions.setXYZ(i, currentPos.x, currentPos.y, currentPos.z);
            velocities.setXYZ(i, tempCurrentVel.x, tempCurrentVel.y, tempCurrentVel.z);
        }
        positions.needsUpdate = true;
    }

    controls.update();
    renderer.render(scene, camera);
}

// --- 이벤트 핸들러 ---
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function onMouseMove(event) {
    if (isViewerMode) return;
    updateMousePosition(event.clientX, event.clientY);
}

function onTouchMove(event) {
    if (isViewerMode) return;
    if (event.touches.length > 0) updateMousePosition(event.touches[0].clientX, event.touches[0].clientY);
}

function onTouchEnd() {
    mouse.x = -100;
    mouse.y = -100;
}

function updateMousePosition(x, y) {
    mouse.x = (x / window.innerWidth) * 2 - 1;
    mouse.y = -(y / window.innerHeight) * 2 + 1;
}

function onMouseWheel(event) {
    if (isViewerMode) {
        event.preventDefault();
        let currentValue = parseFloat(toothScaleSlider.value);
        const step = parseFloat(toothScaleSlider.step);
        const min = parseFloat(toothScaleSlider.min);
        const max = parseFloat(toothScaleSlider.max);
        if (event.deltaY < 0) currentValue = Math.min(max, currentValue + step);
        else currentValue = Math.max(min, currentValue - step);
        currentValue = Math.round(currentValue / step) * step;
        toothScaleSlider.value = currentValue;
        toothScaleSlider.dispatchEvent(new Event('input'));
    }
}

function togglePause() {
    isPaused = !isPaused;
    pauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
    if (!isPaused) clock.getDelta();
}

function resetAnimation() {
    clock.elapsedTime = 0;
    if (isPaused) togglePause();
}

function switchLanguage(lang) {
    if (lang === 'en') {
        manualEn.classList.remove('hidden');
        manualKo.classList.add('hidden');
        langEnBtn.classList.replace('bg-gray-600', 'bg-sky-600');
        langKoBtn.classList.replace('bg-sky-600', 'bg-gray-600');
    } else if (lang === 'ko') {
        manualKo.classList.remove('hidden');
        manualEn.classList.add('hidden');
        langKoBtn.classList.replace('bg-gray-600', 'bg-sky-600');
        langEnBtn.classList.replace('bg-sky-600', 'bg-gray-600');
    }
}

function setParticleColor(hex) {
    if (particles) particles.material.color.set(hex);
    if (colorPicker.value.toLowerCase() !== hex.toLowerCase()) colorPicker.value = hex;
}

// --- 모드 전환 ---
function setMode(toViewerMode) {
    isViewerMode = toViewerMode;
    const animationModeBtn = document.getElementById('animationModeBtn');
    const viewerModeBtn = document.getElementById('viewerModeBtn');
    const viewpointControls = document.getElementById('viewpointControls');

    if (gsapAnimation) gsapAnimation.kill();

    const clearButtonColors = (btn) => {
        btn.classList.remove(
            'bg-green-500', 'hover:bg-green-600', 'bg-green-700', 'hover:bg-green-800',
            'bg-blue-500', 'hover:bg-blue-600', 'bg-blue-700', 'hover:bg-blue-800',
            'bg-gray-600', 'hover:bg-gray-700'
        );
    };
    clearButtonColors(animationModeBtn);
    clearButtonColors(viewerModeBtn);

    if (isViewerMode) {
        viewerModeBtn.classList.add('bg-blue-500', 'hover:bg-blue-600');
        animationModeBtn.classList.add('bg-gray-600', 'hover:bg-gray-700');
        speedControl.style.display = 'none';
        actionControls.style.display = 'none';
        viewpointControls.style.display = 'flex';
        controlsPanel.classList.add('translate-x-full');
        controls.autoRotate = false;

        gsapAnimation = gsap.to(particles.geometry.attributes.position.array, {
            duration: 2,
            ease: 'power3.inOut',
            endArray: particles.geometry.attributes.targetPosition.array,
            onUpdate: () => { particles.geometry.attributes.position.needsUpdate = true; },
        });
    } else {
        animationModeBtn.classList.add('bg-green-500', 'hover:bg-green-600');
        viewerModeBtn.classList.add('bg-gray-600', 'hover:bg-gray-700');
        speedControl.style.display = 'flex';
        actionControls.style.display = 'flex';
        viewpointControls.style.display = 'none';
        controlsPanel.classList.add('translate-x-full');
        controls.autoRotate = true;
        particles.geometry.attributes.velocity.array.fill(0);
    }
}

// --- 카메라 뷰 ---
function setCameraView(view) {
    if (!particles) return;
    const target = new THREE.Vector3(0, 0, 0);
    let newPosition;
    const box = new THREE.Box3().setFromObject(particles);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = camera.fov * (Math.PI / 180);
    let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2));
    cameraZ *= 1.2;

    switch (view) {
        case 'front': newPosition = new THREE.Vector3(0, 0, cameraZ); break;
        case 'side': newPosition = new THREE.Vector3(cameraZ, 0, 0); break;
        case 'top': newPosition = new THREE.Vector3(0, cameraZ, 0); break;
        case 'bottom': newPosition = new THREE.Vector3(0, -cameraZ, 0); break;
        default: newPosition = camera.position.clone();
    }

    gsap.to(camera.position, {
        duration: 1,
        x: newPosition.x, y: newPosition.y, z: newPosition.z,
        onUpdate: () => controls.update(),
        onComplete: () => { controls.target.copy(target); controls.update(); },
    });
}

function fitCameraToModel() {
    if (!particles) return;
    const box = new THREE.Box3().setFromObject(particles);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = camera.fov * (Math.PI / 180);
    let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2));
    cameraZ *= 1.2;

    gsap.to(camera.position, {
        duration: 1,
        x: center.x, y: center.y, z: center.z + cameraZ,
        onUpdate: () => controls.update(),
        onComplete: () => { controls.target.copy(center); controls.update(); },
    });
}

// =========================================================================
//  딥링크 / 공유 / 저장 / 자동순환
// =========================================================================
function currentColorHex() {
    return particles ? '#' + particles.material.color.getHexString() : colorPicker.value;
}

function buildParams() {
    const p = new URLSearchParams();
    p.set('obj', currentObjectId);
    if (currentObjectId === 'text') p.set('t', currentText);
    p.set('c', currentColorHex().replace('#', ''));
    p.set('s', parseFloat(sizeSlider.value).toString());
    p.set('sc', parseFloat(toothScaleSlider.value).toString());
    p.set('sp', animationSpeed.toString());
    p.set('m', isViewerMode ? 'view' : 'anim');
    return p;
}

function updateHash() {
    if (!isReady) return;
    try {
        history.replaceState(null, '', '#' + buildParams().toString());
    } catch (e) { /* noop */ }
}

function parseHash() {
    const raw = location.hash.replace(/^#/, '');
    const p = new URLSearchParams(raw);
    const state = {};
    if (p.has('obj') && OBJECTS.some((o) => o.id === p.get('obj'))) state.obj = p.get('obj');
    if (p.has('t')) state.text = p.get('t');
    if (p.has('c')) state.color = '#' + p.get('c').replace('#', '');
    if (p.has('s')) state.size = p.get('s');
    if (p.has('sc')) state.scale = p.get('sc');
    if (p.has('sp')) state.speed = p.get('sp');
    if (p.has('m')) state.mode = p.get('m');
    return state;
}

function applyStateToUI(state) {
    if (state.obj) currentObjectId = state.obj;
    if (state.text) { currentText = state.text; textInput.value = state.text; }
    if (state.color && /^#[0-9a-fA-F]{6}$/.test(state.color)) colorPicker.value = state.color;
    if (state.size) sizeSlider.value = state.size;
    if (state.scale) toothScaleSlider.value = state.scale;
    if (state.speed) { speedSlider.value = state.speed; animationSpeed = parseFloat(state.speed); }
    objectSelect.value = currentObjectId;
}

function shareLink() {
    const url = location.origin + location.pathname + '#' + buildParams().toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url)
            .then(() => toast('🔗 공유 링크가 복사되었습니다'))
            .catch(() => window.prompt('아래 링크를 복사하세요', url));
    } else {
        window.prompt('아래 링크를 복사하세요', url);
    }
}

function saveSnapshot() {
    if (!renderer) return;
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
        if (!blob) { toast('저장 실패'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `dental-particle-${currentObjectId}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast('📸 이미지를 저장했습니다');
    }, 'image/png');
}

function toggleCycle() {
    if (cycleTimer) {
        clearInterval(cycleTimer);
        cycleTimer = null;
        cycleBtn.classList.remove('bg-amber-500', 'hover:bg-amber-600');
        cycleBtn.classList.add('bg-gray-600', 'hover:bg-gray-700');
        toast('자동 순환 정지');
    } else {
        cycleTimer = setInterval(cycleNext, 6000);
        cycleBtn.classList.remove('bg-gray-600', 'hover:bg-gray-700');
        cycleBtn.classList.add('bg-amber-500', 'hover:bg-amber-600');
        toast('🔄 자동 순환 시작 (6초 간격)');
    }
}

function cycleNext() {
    const list = OBJECTS.filter((o) => o.type !== 'text').map((o) => o.id);
    let idx = list.indexOf(currentObjectId);
    if (idx < 0) idx = 0;
    switchObject(list[(idx + 1) % list.length]);
}

// --- UI 헬퍼 ---
function updateTextGroup(id) {
    if (!textInputGroup) return;
    if (id === 'text') { textInputGroup.classList.remove('hidden'); textInputGroup.classList.add('flex'); }
    else { textInputGroup.classList.add('hidden'); textInputGroup.classList.remove('flex'); }
}

let toastTimer = null;
function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove('opacity-0');
    toastEl.classList.add('opacity-100');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.add('opacity-0');
        toastEl.classList.remove('opacity-100');
    }, 1900);
}

function showLoader(show) {
    if (!loader) return;
    if (show) loader.classList.remove('hidden');
    else loader.classList.add('hidden');
}
function hideLoader() { showLoader(false); }

// --- 시작 ---
init();
