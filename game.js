// Three.js is now loaded globally via script tag


// GARAGE: six selectable vehicles. Car 1 is free; the others need a real rewarded ad.
const GARAGE_CARS = [
    { name: 'SPORTS CAR', description: 'Your journey starts here.', color: 0x00cfff, width: 1.6, length: 3.2 },
    { name: 'BLACK SUPERCAR', description: 'A sleek dark performance machine.', color: 0x252a35, width: 1.75, length: 3.5 },
    { name: 'YELLOW RACER', description: 'Bright style with a racing look.', color: 0xffc400, width: 1.7, length: 3.4 },
    { name: 'BLUE HYPERCAR', description: 'A bold blue high-performance ride.', color: 0x126bff, width: 1.8, length: 3.6 },
    { name: 'WHITE LUXURY', description: 'Clean lines and premium styling.', color: 0xe9edf4, width: 1.75, length: 3.45 },
    { name: 'GREEN BEAST', description: 'A powerful green street machine.', color: 0x19b76a, width: 1.85, length: 3.55 }
];

let selectedCarIndex = 0;
let unlockedCars = [0];

try {
    const savedCars = JSON.parse(localStorage.getItem('3dDriverUnlockedCars') || '[0]');
    if (Array.isArray(savedCars)) {
        unlockedCars = [...new Set([0, ...savedCars.filter(n => Number.isInteger(n) && n >= 0 && n < GARAGE_CARS.length)])];
    }
    const savedSelection = Number(localStorage.getItem('3dDriverSelectedCar') || 0);
    if (Number.isInteger(savedSelection) && unlockedCars.includes(savedSelection)) {
        selectedCarIndex = savedSelection;
    }
} catch (error) {
    unlockedCars = [0];
    selectedCarIndex = 0;
}

function isCarUnlocked(index) {
    return unlockedCars.includes(index);
}

function refreshGarage() {
    const car = GARAGE_CARS[selectedCarIndex];
    const name = document.getElementById('car-name');
    const description = document.getElementById('car-description');
    const number = document.getElementById('car-number');
    const status = document.getElementById('car-status');
    const unlockButton = document.getElementById('unlock-car');
    const playButton = document.getElementById('start-game');

    if (name) name.textContent = car.name;
    if (description) description.textContent = car.description;
    if (number) number.textContent = String(selectedCarIndex + 1).padStart(2, '0');

    const unlocked = isCarUnlocked(selectedCarIndex);
    if (status) status.textContent = unlocked ? '✓ READY TO DRIVE' : '🔒 LOCKED VEHICLE';
    if (unlockButton) unlockButton.classList.toggle('hidden', unlocked);
    if (playButton) playButton.classList.toggle('hidden', !unlocked);

    document.querySelectorAll('.car-card').forEach(card => {
        const index = Number(card.dataset.car);
        const cardUnlocked = isCarUnlocked(index);
        card.classList.toggle('active', index === selectedCarIndex);
        card.classList.toggle('locked', !cardUnlocked);
        const statusLabel = card.querySelector('.car-card-status');
        if (statusLabel) statusLabel.textContent = cardUnlocked ? 'UNLOCKED' : 'LOCKED';
    });

    const dots = document.querySelectorAll('.selection-indicator span');
    dots.forEach((dot, index) => dot.classList.toggle('active-dot', index === selectedCarIndex));
}

function selectGarageCar(index) {
    if (state.isPlaying || !Number.isInteger(index) || index < 0 || index >= GARAGE_CARS.length) return;
    selectedCarIndex = index;
    try { localStorage.setItem('3dDriverSelectedCar', String(index)); } catch (error) {}
    if (playerCar) {
        scene.remove(playerCar);
        playerCar = createCarMesh(GARAGE_CARS[index].color, index);
        scene.add(playerCar);
    }
    refreshGarage();
}

function unlockSelectedCar() {
    // A genuine rewarded-ad provider must call this only after confirming completion.
    if (isCarUnlocked(selectedCarIndex)) return;
    unlockedCars.push(selectedCarIndex);
    try {
        localStorage.setItem('3dDriverUnlockedCars', JSON.stringify(unlockedCars));
    } catch (error) {}
    refreshGarage();
}


// Game State
const state = {
    isPlaying: false,
    score: 0,
    speed: 0.1, // Start at minSpeed (20 km/h)
    targetSpeed: 0,
    lane: 0, // -1 (left), 0 (center), 1 (right)
    gameOver: false,
    lastObstacleTime: 0,
    input: { up: false, down: false }
};
// SOUNDS + HIGH SCORE
let audioContext = null;
let engineOscillator = null;
let engineGain = null;
let wasBraking = false;
let highScoreBeatenThisRun = false;
let highScore = Number(localStorage.getItem('3dDriverHighScore') || 0);

function prepareAudio() {
    const AudioClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioClass) return;

    if (!audioContext) audioContext = new AudioClass();
    if (audioContext.state === 'suspended') audioContext.resume();
}

function playTone(start, end, duration, type = 'sine', volume = 0.12) {
    if (!audioContext) return;

    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;

    osc.type = type;
    osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, end), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(audioContext.destination);

    osc.start(now);
    osc.stop(now + duration);
}

function updateEngineSound() {
    if (!audioContext) return;

    if (state.isPlaying && state.input.up) {
        if (!engineOscillator) {
            engineOscillator = audioContext.createOscillator();
            engineGain = audioContext.createGain();

            engineOscillator.type = 'sawtooth';
            engineGain.gain.value = 0.0001;

            engineOscillator.connect(engineGain);
            engineGain.connect(audioContext.destination);
            engineOscillator.start();
        }

        engineOscillator.frequency.setTargetAtTime(
            65 + state.speed * 95,
            audioContext.currentTime,
            0.08
        );

        engineGain.gain.setTargetAtTime(0.18, audioContext.currentTime, 0.05);
    } else if (engineOscillator) {
        engineGain.gain.setTargetAtTime(0.0001, audioContext.currentTime, 0.04);

        const oldOscillator = engineOscillator;
        engineOscillator = null;
        engineGain = null;

        setTimeout(() => {
            try { oldOscillator.stop(); } catch (e) {}
            try { oldOscillator.disconnect(); } catch (e) {}
        }, 180);
    }
}

function playBrakeSound() {
    playTone(700, 100, 0.35, 'sawtooth', 0.20);
}

function playCrashSound() {
   playTone(180, 38, 0.55, 'sawtooth', 0.20);
}

function playHighScoreSound() {
    playTone(520, 780, 0.16, 'sine', 0.20);
    setTimeout(() => playTone(780, 1040, 0.24, 'sine', 0.20), 150);
}

function updateScoreDisplay(score) {
    document.getElementById('score').innerHTML =
        `<span>SCORE: ${score}</span>` +
        `<span style="color:#00ffff;text-shadow:0 0 6px #00ffff,0 0 14px #a000ff;margin-left:14px;">HIGH SCORE: ${highScore}</span>`;
}

// Configuration
const CONFIG = {
    laneWidth: 3,
    cameraHeight: 5,
    cameraDistance: 8,
    fogColor: 0x300060, // Brighter Purple for visible sky
    gridColor: 0xff00de,
    roadLength: 400,
    roadWidth: 12,
    maxSpeed: 1.5,
    minSpeed: 0.1,
    acceleration: 0.005, // Much slower acceleration
    deceleration: 0.03,
    friction: 0.002
};

// Scene Setup
const scene = new THREE.Scene();
// Linear Fog for smooth horizon
scene.fog = new THREE.Fog(CONFIG.fogColor, 50, 900);
scene.background = new THREE.Color(CONFIG.fogColor);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('game-container').appendChild(renderer.domElement);

// Lights
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);

// Objects
let playerCar;
let roadPlane;
let laneMarkers = [];
let obstacles = [];
let environment = [];
let sun;
let gridHelper;

function init() {
    createEnvironment();
    createRoad();
    createPlayer();

    // Initial Camera Position
    camera.position.set(0, CONFIG.cameraHeight, CONFIG.cameraDistance);
    camera.lookAt(0, 0, -10);

    // Event Listeners
    window.addEventListener('resize', onWindowResize, false);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    document.addEventListener('touchstart', handleTouch);

    // Button Controls
    const btnGas = document.getElementById('btn-gas');
    const btnBrake = document.getElementById('btn-brake');
    const btnLeft = document.getElementById('btn-left');
    const btnRight = document.getElementById('btn-right');

    if (btnGas && btnBrake) {
        btnGas.addEventListener('touchstart', (e) => { e.preventDefault(); state.input.up = true; });
        btnGas.addEventListener('touchend', (e) => { e.preventDefault(); state.input.up = false; });
        btnGas.addEventListener('mousedown', () => { state.input.up = true; });
        btnGas.addEventListener('mouseup', () => { state.input.up = false; });

        btnBrake.addEventListener('touchstart', (e) => { e.preventDefault(); state.input.down = true; });
        btnBrake.addEventListener('touchend', (e) => { e.preventDefault(); state.input.down = false; });
        btnBrake.addEventListener('mousedown', () => { state.input.down = true; });
        btnBrake.addEventListener('mouseup', () => { state.input.down = false; });
    }

    if (btnLeft && btnRight) {
        btnLeft.addEventListener('touchstart', (e) => { e.preventDefault(); changeLane(-1); });
        btnLeft.addEventListener('mousedown', () => { changeLane(-1); });
        btnRight.addEventListener('touchstart', (e) => { e.preventDefault(); changeLane(1); });
        btnRight.addEventListener('mousedown', () => { changeLane(1); });
    }

    // About Modal
    const aboutBtn = document.getElementById('btn-about');
    const aboutModal = document.getElementById('about-modal');
    const closeAbout = document.getElementById('close-about');

    if (aboutBtn && aboutModal && closeAbout) {
        aboutBtn.addEventListener('click', () => aboutModal.classList.remove('hidden'));
        closeAbout.addEventListener('click', () => aboutModal.classList.add('hidden'));
    }

    // Garage / lobby controls
    const playButton = document.getElementById('start-game');
    const previousCar = document.getElementById('car-prev');
    const nextCar = document.getElementById('car-next');
    const unlockButton = document.getElementById('unlock-car');

    if (playButton) playButton.addEventListener('click', startGame);

    if (previousCar) {
        previousCar.addEventListener('click', () => {
            selectGarageCar((selectedCarIndex - 1 + GARAGE_CARS.length) % GARAGE_CARS.length);
        });
    }

    if (nextCar) {
        nextCar.addEventListener('click', () => {
            selectGarageCar((selectedCarIndex + 1) % GARAGE_CARS.length);
        });
    }

    document.querySelectorAll('.car-card').forEach(card => {
        card.addEventListener('click', () => selectGarageCar(Number(card.dataset.car)));
    });

    if (unlockButton) {
        unlockButton.addEventListener('click', () => {
            alert('Rewarded ads are not connected yet. Connect an ad provider before unlocking this car.');
        });
    }

    const oldStartScreen = document.getElementById('start-screen');
    if (oldStartScreen) oldStartScreen.addEventListener('click', startGame);

    const gameOverScreen = document.getElementById('game-over');
    if (gameOverScreen) gameOverScreen.addEventListener('click', resetGame);

    refreshGarage();
    animate();
}

function createEnvironment() {
    const sunGeo = new THREE.SphereGeometry(60, 32, 32);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xff0055, fog: false });
    sun = new THREE.Mesh(sunGeo, sunMat);
    sun.position.set(200, 100, -800);
    scene.add(sun);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 0, 85, 1)');
    gradient.addColorStop(0.4, 'rgba(255, 0, 85, 0.4)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);

    const glowTexture = new THREE.CanvasTexture(canvas);
    const glowMat = new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xff0055,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending
    });

    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(400, 400, 1);
    glow.position.copy(sun.position);
    scene.add(glow);

    const starGeo = new THREE.BufferGeometry();
    const starCount = 500;
    const starPos = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount * 3; i++) {
        starPos[i] = (Math.random() - 0.5) * 1500;
        starPos[i + 1] = Math.abs(starPos[i + 1]);
    }

    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, fog: false });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
}

function createRoad() {
    const curvatureVertexShader = `
        varying vec2 vUv;
        varying float vDist;
        void main() {
            vUv = uv;
            vec3 pos = position;
            vec4 worldPos = modelMatrix * vec4(pos, 1.0);
            float zDist = worldPos.z - 10.0;
            if (zDist < 0.0) {
                worldPos.y -= pow(zDist, 2.0) * 0.0002;
            }
            vDist = zDist;
            gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
    `;

    const geometry = new THREE.PlaneGeometry(CONFIG.roadWidth, CONFIG.roadLength, 1, 100);

    const roadMat = new THREE.ShaderMaterial({
        vertexShader: curvatureVertexShader,
        fragmentShader: `
            varying vec2 vUv;
            void main() {
                vec3 color = vec3(0.06, 0.06, 0.06);
                gl_FragColor = vec4(color, 1.0);
            }
        `,
        side: THREE.DoubleSide
    });

    roadPlane = new THREE.Mesh(geometry, roadMat);
    roadPlane.rotation.x = -Math.PI / 2;
    roadPlane.position.y = 0.05;
    roadPlane.position.z = -100;
    scene.add(roadPlane);

    const gridGeo = new THREE.PlaneGeometry(2000, 2000, 100, 100);
    const gridUniforms = {
        uColor: { value: new THREE.Color(CONFIG.gridColor) },
        uOffset: { value: 0 }
    };

    const gridMat = new THREE.ShaderMaterial({
        uniforms: gridUniforms,
        vertexShader: curvatureVertexShader,
        fragmentShader: `
            uniform vec3 uColor;
            uniform float uOffset;
            varying vec2 vUv;
            varying float vDist;
            void main() {
                float scale = 100.0;
                vec2 grid = fract(vUv * scale + vec2(0.0, uOffset));
                float lineThickness = 0.05;
                float line = step(1.0 - lineThickness, grid.x) + step(1.0 - lineThickness, grid.y);
                float fade = 1.0 - smoothstep(0.0, 800.0, abs(vDist));
                vec3 bgColor = vec3(0.0, 0.0, 0.0);
                vec3 lineColor = uColor;
                vec3 color = mix(bgColor, lineColor, line);
                gl_FragColor = vec4(color * fade, 1.0);
            }
        `,
        transparent: false,
        side: THREE.DoubleSide
    });

    gridHelper = new THREE.Mesh(gridGeo, gridMat);
    gridHelper.rotation.x = -Math.PI / 2;
    gridHelper.position.y = 0;
    gridHelper.position.z = -500;
    scene.add(gridHelper);
    gridHelper.userData = { uniforms: gridUniforms };

    const markerGeo = new THREE.PlaneGeometry(0.2, 3);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (let i = 0; i < 20; i++) {
        const zPos = -10 + (i * 20);

        const m1 = new THREE.Mesh(markerGeo, markerMat);
        m1.rotation.x = -Math.PI / 2;
        m1.position.set(-1.5, 0.1, zPos);
        m1.userData.initialY = 0.1;
        scene.add(m1);
        laneMarkers.push(m1);

        const m2 = new THREE.Mesh(markerGeo, markerMat);
        m2.rotation.x = -Math.PI / 2;
        m2.position.set(1.5, 0.1, zPos);
        m2.userData.initialY = 0.1;
        scene.add(m2);
        laneMarkers.push(m2);
    }

    const borderGeo = new THREE.PlaneGeometry(1, CONFIG.roadLength, 1, 100);
    const borderMat = new THREE.ShaderMaterial({
        vertexShader: curvatureVertexShader,
        fragmentShader: `
            void main() {
                gl_FragColor = vec4(0.0, 1.0, 1.0, 1.0);
            }
        `,
        side: THREE.DoubleSide
    });

    const leftBorder = new THREE.Mesh(borderGeo, borderMat);
    leftBorder.rotation.x = -Math.PI / 2;
    leftBorder.position.set(-CONFIG.roadWidth / 2 - 0.5, 0.1, -100);
    scene.add(leftBorder);

    const rightBorder = new THREE.Mesh(borderGeo, borderMat);
    rightBorder.rotation.x = -Math.PI / 2;
    rightBorder.position.set(CONFIG.roadWidth / 2 + 0.5, 0.1, -100);
    scene.add(rightBorder);
}

function createCarMesh(color, design = 0) {
    const carGroup = new THREE.Group();
    const carSpec = GARAGE_CARS[design] || GARAGE_CARS[0];
    const bodyWidth = carSpec.width || 1.6;
    const bodyLength = carSpec.length || 3.2;

    const chassisGeo = new THREE.BoxGeometry(bodyWidth, 0.5, bodyLength);
    const chassisMat = new THREE.MeshStandardMaterial({
        color: color,
        roughness: 0.2,
        metalness: 0.8
    });

    const chassis = new THREE.Mesh(chassisGeo, chassisMat);
    chassis.position.y = 0.5;
    carGroup.add(chassis);

    const cabinGeo = new THREE.BoxGeometry(bodyWidth * 0.75, 0.4, bodyLength * 0.47);
    const cabinMat = new THREE.MeshStandardMaterial({
        color: 0x111111,
        roughness: 0.1
    });

    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 0.95, -bodyLength * 0.06);
    carGroup.add(cabin);

    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.4, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222222 });

    const positions = [
        { x: -bodyWidth * 0.56, z: bodyLength * 0.31 },
        { x: bodyWidth * 0.56, z: bodyLength * 0.31 },
        { x: -bodyWidth * 0.56, z: -bodyLength * 0.37 },
        { x: bodyWidth * 0.56, z: -bodyLength * 0.37 }
    ];

    positions.forEach(pos => {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(pos.x, 0.35, pos.z);
        carGroup.add(wheel);
    });

    const lightGeo = new THREE.BoxGeometry(0.3, 0.1, 0.1);

    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.2, 'rgba(255, 255, 255, 0.8)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);
    const glowTex = new THREE.CanvasTexture(canvas);

    const tailLightMat = new THREE.MeshStandardMaterial({
        color: 0xff0000,
        emissive: 0xff0000,
        emissiveMap: glowTex,
        emissiveIntensity: 2
    });

    const tailLeft = new THREE.Mesh(lightGeo, tailLightMat);
    tailLeft.position.set(-bodyWidth * 0.32, 0.6, bodyLength / 2);
    carGroup.add(tailLeft);

    const tailRight = new THREE.Mesh(lightGeo, tailLightMat);
    tailRight.position.set(bodyWidth * 0.32, 0.6, bodyLength / 2);
    carGroup.add(tailRight);

    const headLightMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveMap: glowTex,
        emissiveIntensity: 2
    });

    const headLeft = new THREE.Mesh(lightGeo, headLightMat);
    headLeft.position.set(-bodyWidth * 0.32, 0.6, -bodyLength / 2);
    carGroup.add(headLeft);

    const headRight = new THREE.Mesh(lightGeo, headLightMat);
    headRight.position.set(bodyWidth * 0.32, 0.6, -bodyLength / 2);
    carGroup.add(headRight);

    return carGroup;
}
function createPlayer() {
    const car = GARAGE_CARS[selectedCarIndex] || GARAGE_CARS[0];
    playerCar = createCarMesh(car.color, selectedCarIndex);
    scene.add(playerCar);
}

function spawnObstacle() {
    if (!state.isPlaying) return;

    const now = Date.now();
    if (now - state.lastObstacleTime < 800) return;
    state.lastObstacleTime = now;

    const lane = Math.floor(Math.random() * 3) - 1;
    const colors = [0xff0000, 0x00ff00, 0xffff00, 0xff00ff];
    const color = colors[Math.floor(Math.random() * colors.length)];

    const obstacle = createCarMesh(color);
    obstacle.position.set(lane * CONFIG.laneWidth, 0, -300);
    obstacle.userData.initialY = 0;

    scene.add(obstacle);
    obstacles.push(obstacle);
}

function createWindowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 64, 64);

    const colors = ['#ff00ff', '#00ffff', '#ffff00', '#ff0000'];
    const color = colors[Math.floor(Math.random() * colors.length)];

    ctx.fillStyle = color;

    if (Math.random() > 0.3) ctx.fillRect(8, 8, 20, 20);
    if (Math.random() > 0.3) ctx.fillRect(36, 8, 20, 20);
    if (Math.random() > 0.3) ctx.fillRect(8, 36, 20, 20);
    if (Math.random() > 0.3) ctx.fillRect(36, 36, 20, 20);

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    return texture;
}

function spawnEnvironment() {
    if (!state.isPlaying) return;

    const side = Math.random() > 0.5 ? 1 : -1;
    const xPos = side * (15 + Math.random() * 30);

    let obj;
    let initialY = 0;

    if (Math.random() > 0.5) {
        const group = new THREE.Group();

        const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.5, 0.5, 2),
            new THREE.MeshStandardMaterial({ color: 0x884400 })
        );
        trunk.position.y = 1;

        const leaves = new THREE.Mesh(
            new THREE.ConeGeometry(2, 5, 8),
            new THREE.MeshStandardMaterial({
                color: 0x00ff00,
                emissive: 0x00ff00,
                emissiveIntensity: 0.8
            })
        );
        leaves.position.y = 3.5;

        group.add(trunk);
        group.add(leaves);
        obj = group;
        initialY = 0;
    } else {
        const height = 10 + Math.random() * 20;
        const geometry = new THREE.BoxGeometry(5, height, 5);

        const texture = createWindowTexture();
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(1, Math.floor(height / 5));

        const material = new THREE.MeshStandardMaterial({
            color: 0x111111,
            emissive: 0xffffff,
            emissiveMap: texture,
            emissiveIntensity: 1
        });

        obj = new THREE.Mesh(geometry, material);
        obj.position.y = height / 2;
        initialY = height / 2;
    }

    obj.position.x = xPos;
    obj.position.z = -300;
    obj.userData.initialY = initialY;

    scene.add(obj);
    environment.push(obj);
}

function startGame() {
    if (state.isPlaying) return;

    prepareAudio();
    wasBraking = false;
    highScoreBeatenThisRun = false;
    state.isPlaying = true;
    state.gameOver = false;
    state.score = 0;
    state.speed = CONFIG.minSpeed;
    state.lastObstacleTime = Date.now();

    obstacles.forEach(obs => scene.remove(obs));
    obstacles = [];

    environment.forEach(env => scene.remove(env));
    environment = [];

    const lobby = document.getElementById('lobby-screen');
    const oldStartScreen = document.getElementById('start-screen');
    const gameOverScreen = document.getElementById('game-over');

    if (lobby) lobby.classList.add('hidden');
    if (oldStartScreen) oldStartScreen.classList.add('hidden');
    if (gameOverScreen) gameOverScreen.classList.add('hidden');
}

function resetGame() {
    state.lane = 0;
    playerCar.position.x = 0;
    startGame();
}

function gameOver() {
    playCrashSound();

    state.input.up = false;
    state.input.down = false;
    updateEngineSound();

    state.isPlaying = false;
    state.gameOver = true;

    document.getElementById('game-over').classList.remove('hidden');
}

function handleKeyDown(event) {
    const lobby = document.getElementById('lobby-screen');

    if (!state.isPlaying && lobby && !lobby.classList.contains('hidden')) return;

    if (!state.isPlaying) {
        if (!state.gameOver) {
            startGame();
        } else {
            resetGame();
        }
        return;
    }

    if (event.key === 'ArrowLeft' || event.key === 'a') {
        changeLane(-1);
    } else if (event.key === 'ArrowRight' || event.key === 'd') {
        changeLane(1);
    } else if (event.key === 'ArrowUp' || event.key === 'w') {
        state.input.up = true;
    } else if (event.key === 'ArrowDown' || event.key === 's') {
        state.input.down = true;
    }
}

function handleKeyUp(event) {
    if (event.key === 'ArrowUp' || event.key === 'w') {
        state.input.up = false;
    } else if (event.key === 'ArrowDown' || event.key === 's') {
        state.input.down = false;
    }
}

function handleTouch(event) {
    if (!state.isPlaying) return;
    if (event.target.tagName === 'BUTTON') return;

    const touchY = event.touches[0].clientY;
    const touchX = event.touches[0].clientX;

    if (touchY > window.innerHeight - 150) return;

    const halfWidth = window.innerWidth / 2;

    if (touchX < halfWidth) {
        changeLane(-1);
    } else {
        changeLane(1);
    }
}

function changeLane(direction) {
    const newLane = state.lane + direction;

    if (newLane >= -1 && newLane <= 1) {
        state.lane = newLane;
    }
}

function update() {
    if (!state.isPlaying) return;

    const accelerationFactor = 1 - (state.speed / CONFIG.maxSpeed);

    if (state.input.up) {
        state.speed += CONFIG.acceleration * Math.max(0.1, accelerationFactor);
    } else if (state.input.down) {
        state.speed -= CONFIG.deceleration;
    } else {
        state.speed -= CONFIG.friction;
    }

    if (state.speed > CONFIG.maxSpeed) state.speed = CONFIG.maxSpeed;
    if (state.speed < CONFIG.minSpeed) state.speed = CONFIG.minSpeed;

    updateEngineSound();

    if (state.input.down && !wasBraking) {
        playBrakeSound();
    }

    wasBraking = state.input.down;

    const targetX = state.lane * CONFIG.laneWidth;
    playerCar.position.x += (targetX - playerCar.position.x) * 0.15;
    playerCar.rotation.z = (playerCar.position.x - targetX) * 0.1;

    laneMarkers.forEach(marker => {
        marker.position.z += state.speed;

        if (marker.position.z > 10) {
            marker.position.z -= 400;
        }

        const zDist = marker.position.z - 10.0;

        if (zDist < 0) {
            const drop = Math.pow(zDist, 2) * 0.0002;
            marker.position.y = (marker.userData.initialY || 0.1) - drop;
        } else {
            marker.position.y = (marker.userData.initialY || 0.1);
        }
    });

    if (gridHelper && gridHelper.userData.uniforms) {
        gridHelper.userData.uniforms.uOffset.value += state.speed / 20.0;
    }

    if (state.speed > 0) {
        if (Math.random() < 0.02 + (state.score / 10000)) {
            spawnObstacle();
        }

        if (Math.random() < 0.1) {
            spawnEnvironment();
        }
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
        const obs = obstacles[i];
        obs.position.z += state.speed;

        const zDist = obs.position.z - 10.0;

        if (zDist < 0) {
            const drop = Math.pow(zDist, 2) * 0.0002;
            obs.position.y = (obs.userData.initialY || 0) - drop;
        } else {
            obs.position.y = (obs.userData.initialY || 0);
        }

        if (obs.position.z > -2 && obs.position.z < 2) {
            if (Math.abs(obs.position.x - playerCar.position.x) < 1.2) {
                gameOver();
            }
        }

        if (obs.position.z > 10) {
            scene.remove(obs);
            obstacles.splice(i, 1);
        }
    }

    for (let i = environment.length - 1; i >= 0; i--) {
        const env = environment[i];
        env.position.z += state.speed;

        const zDist = env.position.z - 10.0;

        if (zDist < 0) {
            const drop = Math.pow(zDist, 2) * 0.0002;
            env.position.y = (env.userData.initialY || 0) - drop;
        } else {
            env.position.y = (env.userData.initialY || 0);
        }

        if (env.position.z > 10) {
            scene.remove(env);
            environment.splice(i, 1);
        }
    }

    state.score += state.speed;

    const currentScore = Math.floor(state.score / 10);

    if (currentScore > highScore) {
        highScore = currentScore;
        localStorage.setItem('3dDriverHighScore', String(highScore));

        if (!highScoreBeatenThisRun) {
            highScoreBeatenThisRun = true;
            playHighScoreSound();
        }
    }

    updateScoreDisplay(currentScore);

    const kmh = Math.floor(state.speed * 200);
    document.getElementById('speedometer').innerText = `SPEED: ${kmh} km/h`;
}

function animate() {
    requestAnimationFrame(animate);
    update();
    renderer.render(scene, camera);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

init();
