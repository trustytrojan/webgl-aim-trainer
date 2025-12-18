const canvas = document.getElementById('canvas');
const statsEl = document.getElementById('stats');
const targetSelect = document.getElementById('targetShader');
const sensEl = document.getElementById('sensitivity');
const sensVal = document.getElementById('sensVal');
const resetBtn = document.getElementById('reset');
const placementSelect = document.getElementById('placementMode');
const gridDims = document.getElementById('gridDims');
const gridRows = document.getElementById('gridRows');
const gridCols = document.getElementById('gridCols');
const gridSpacing = document.getElementById('gridSpacing');
const gridSpacingVal = document.getElementById('gridSpacingVal');
const circleSettings = document.getElementById('circleSettings');
const circleRadius = document.getElementById('circleRadius');
const circleRadiusVal = document.getElementById('circleRadiusVal');
const circleSlots = document.getElementById('circleSlots');
const countWrapper = document.getElementById('countWrapper');
const targetCount = document.getElementById('targetCount');
const respawnEl = document.getElementById('respawnTime');
const respawnVal = document.getElementById('respawnVal');
const colorEl = document.getElementById('targetColor');
const shapeEl = document.getElementById('targetShape');
const targetSize = document.getElementById('targetSize');
const trackMode = document.getElementById('trackMode');
const regenCurve = document.getElementById('regenCurve');
const trackingSettings = document.getElementById('trackingSettings');
const crosshairEl = document.getElementById('crosshair');
const crosshairShape = document.getElementById('crosshairShape');
const crosshairSize = document.getElementById('crosshairSize');
const crosshairColor = document.getElementById('crosshairColor');
const wallColorEl = document.getElementById('wallColor');
const hitVolumeEl = document.getElementById('hitVolume');
const hitVolumeVal = document.getElementById('hitVolumeVal');
const gunColorEl = document.getElementById('gunColor');
const togglePanel = document.getElementById('togglePanel');
const panelBody = document.getElementById('panelBody');

let miniGame = { active: false, timeLeft: 0, hits: 0, trackTime: 0, totalTime: 0 };
let trackingState = { startTime: 0, duration: 0, p0: [0, 0, 0], p1: [0, 0, 0], p2: [0, 0, 0], p3: [0, 0, 0] };
let fixedCurve = { a: [4, 2.1], b: [1.5, 1.3, 0.7], c: [2, 0.5] }; // Coefficients for fixed loop

function resizeCanvas() {
	canvas.width = window.innerWidth;
	canvas.height = window.innerHeight;
	if (canvas.gl) {
		canvas.gl.width = canvas.width;
		canvas.gl.height = canvas.height;
		canvas.gl.viewport(0, 0, canvas.width, canvas.height);
	}
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let shots = 0, hits = 0;
const targets = [];
const hitFX = new Map();
let gridDefinitions = []; // Stores all possible grid positions {x,y,z}
let wallColor = hexToRgb('#59738c');
let recoil = 0;
const RECOIL_IMPULSE = 0.5;
const RECOIL_MAX = 0.5;
const RECOIL_DECAY = 3.5;
const RECOIL_OFFSET_Y = 0.5;
const RECOIL_OFFSET_Z = 0.5;
const RECOIL_TILT = 3;
let pistolMesh = null;
let pistolCenter = [0, 0, 0];
let pistolSize = 1;
const PISTOL_MODEL_PATH = 'model/LowPolyPistol.obj';
const PISTOL_BASE_SCALE = 0.65; // scene scale for pistol after normalization
const PISTOL_BASE_ROT_X = 0.1;  // small upward angle
const PISTOL_BASE_ROT_Y = -Math.PI / 2;
const PISTOL_POS = { x: 0.35, y: -0.4, z: -0.8 };
const GUN_SOUND_PATH = 'sound/GUN_FIRE-GoodSoundForYou-820112263.wav';
const HEADSHOT_SOUND_PATH = 'sound/sound_player_bhit_helmet-1.wav';
let gunColor = hexToRgb('#999999');
let hitVolume = 2.0;
// Audio Context for procedural sounds
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();
let gunShotBuffer = null;
let headshotBuffer = null;

function hexToRgb(hex) {
	const r = parseInt(hex.slice(1, 3), 16) / 255;
	const g = parseInt(hex.slice(3, 5), 16) / 255;
	const b = parseInt(hex.slice(5, 7), 16) / 255;
	return [r, g, b];
}

async function loadObjMesh(url) {
	const text = await fetch(url).then(r => r.text());
	const verts = [];
	const nors = [];
	const triangles = [];

	const lines = text.split(/\r?\n/);
	for (const line of lines) {
		const parts = line.trim().split(/\s+/);
		if (parts.length === 0) continue;
		if (parts[0] === 'v' && parts.length >= 4) {
			verts.push([parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3])]);
		} else if (parts[0] === 'vn' && parts.length >= 4) {
			nors.push([parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3])]);
		} else if (parts[0] === 'f' && parts.length >= 4) {
			const idx = parts.slice(1).map(tok => {
				const [v, , n] = tok.split('/');
				return { v: parseInt(v, 10) - 1, n: n ? parseInt(n, 10) - 1 : null };
			});
			for (let i = 1; i < idx.length - 1; i++) {
				triangles.push([idx[0], idx[i], idx[i + 1]]);
			}
		}
	}

	const out = [];
	let min = [Infinity, Infinity, Infinity];
	let max = [-Infinity, -Infinity, -Infinity];

	const addExtents = p => {
		for (let k = 0; k < 3; k++) {
			if (p[k] < min[k]) min[k] = p[k];
			if (p[k] > max[k]) max[k] = p[k];
		}
	};

	for (const tri of triangles) {
		const p = tri.map(t => verts[t.v]);
		let n;
		if (tri[0].n !== null && nors[tri[0].n]) {
			n = tri.map(t => nors[t.n]);
		} else {
			const a = subtract(p[1], p[0]);
			const b = subtract(p[2], p[0]);
			const faceN = normalize(cross(a, b));
			n = [faceN, faceN, faceN];
		}
		for (let i = 0; i < 3; i++) {
			const pos = p[i];
			const nor = n[i];
			addExtents(pos);
			out.push(pos[0], pos[1], pos[2], nor[0], nor[1], nor[2]);
		}
	}

	const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
	const center = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
	return { mesh: { triangle_strip: false, data: new Float32Array(out) }, center, size };
}

async function loadGunShot() {
	try {
		const arr = await fetch(GUN_SOUND_PATH).then(r => r.arrayBuffer());
		// Safari decodeAudioData requires copy
		gunShotBuffer = await audioCtx.decodeAudioData(arr.slice(0));
	} catch (err) {
		console.warn('Failed to load gun shot sound', err);
	}
}

function playGunShot() {
	if (audioCtx.state === 'suspended') audioCtx.resume();
	if (gunShotBuffer) {
		const src = audioCtx.createBufferSource();
		src.buffer = gunShotBuffer;
		const gain = audioCtx.createGain();
		gain.gain.value = 0.6;
		src.connect(gain);
		gain.connect(audioCtx.destination);
		src.start();
	} else {
		// silent fallback if buffer not ready
	}
}

async function loadHeadshot() {
	try {
		const arr = await fetch(HEADSHOT_SOUND_PATH).then(r => r.arrayBuffer());
		headshotBuffer = await audioCtx.decodeAudioData(arr.slice(0));
	} catch (err) {
		console.warn('Failed to load headshot sound', err);
	}
}

function playHitSound() {
	if (audioCtx.state === 'suspended') audioCtx.resume();
	if (!headshotBuffer) return;
	const src = audioCtx.createBufferSource();
	src.buffer = headshotBuffer;
	const gain = audioCtx.createGain();
	const vol = Math.max(0, hitVolume);
	gain.gain.value = 0.9 * vol;
	src.connect(gain);
	gain.connect(audioCtx.destination);
	src.start();
}

async function loadPistolModel() {
	try {
		const res = await loadObjMesh(PISTOL_MODEL_PATH);
		pistolMesh = res.mesh;
		pistolCenter = res.center;
		pistolSize = res.size;
	} catch (err) {
		console.warn('Failed to load pistol model', err);
	}
}

const camera = { pos: [0, 0, 4.5], yaw: 0, pitch: 0 };

sensEl.oninput = () => sensVal.textContent = sensEl.value;
respawnEl.oninput = () => respawnVal.textContent = respawnEl.value + 's';
hitVolumeEl.oninput = () => {
	hitVolume = parseFloat(hitVolumeEl.value);
	hitVolumeVal.textContent = hitVolume.toFixed(2);
};
hitVolumeEl.dispatchEvent(new Event('input'));

// Crosshair Logic
function updateCrosshair() {
	crosshairEl.className = crosshairShape.value === 'cross' ? '' : crosshairShape.value;
	const size = crosshairSize.value + 'px';
	crosshairEl.style.width = size;
	crosshairEl.style.height = size;
	document.documentElement.style.setProperty('--crosshair-color', crosshairColor.value);
}
crosshairShape.onchange = crosshairSize.oninput = crosshairColor.oninput = updateCrosshair;
updateCrosshair();

function updateWallColor() {
	wallColor = hexToRgb(wallColorEl.value);
}
wallColorEl.oninput = updateWallColor;
updateWallColor();

function updateGunColor() {
	gunColor = hexToRgb(gunColorEl.value);
}
gunColorEl.oninput = updateGunColor;
updateGunColor();

togglePanel.onclick = () => {
	const collapsed = ui.classList.toggle('collapsed');
	togglePanel.textContent = collapsed ? 'Show Settings' : 'Hide Settings';
};

placementSelect.onchange = () => {
	const mode = placementSelect.value;
	gridDims.style.display = mode === 'grid' ? 'inline-flex' : 'none';
	circleSettings.style.display = mode === 'circle' ? 'inline-flex' : 'none';
	countWrapper.style.display = (mode === 'grid' || mode === 'random' || mode === 'circle') ? 'inline' : 'none';
	trackingSettings.style.display = mode === 'tracking' ? 'flex' : 'none';

	// Update Mini Game UI
	if (mode === 'tracking') {
		mgGoalLabel.textContent = 'Goal %';
		mgGoal.value = 50;
	} else {
		mgGoalLabel.textContent = 'Goal';
		mgGoal.value = 30;
	}

	addTargets();
};

function updateTargetSizes() {
	const r = parseFloat(targetSize.value);
	targets.forEach(t => { t.radius = r; });
}

function updateTargetShapes() {
	const s = shapeEl.value;
	targets.forEach(t => {
		t.shape = s === 'mixed' ? (Math.random() > 0.5 ? 'sphere' : 'cube') : s;
	});
}

gridRows.onchange = gridCols.onchange = circleSlots.onchange = targetCount.onchange = addTargets;
targetSize.oninput = updateTargetSizes;
shapeEl.onchange = updateTargetShapes;
gridSpacing.oninput = () => { gridSpacingVal.textContent = gridSpacing.value; updateLayoutPositions(); };
circleRadius.oninput = () => { circleRadiusVal.textContent = circleRadius.value; updateLayoutPositions(); };
trackMode.onchange = () => {
	regenCurve.style.display = trackMode.value === 'fixed' ? 'inline-block' : 'none';
	addTargets();
};
regenCurve.onclick = () => {
	fixedCurve.a = [2 + Math.random() * 4, 1 + Math.random() * 3];
	fixedCurve.b = [1 + Math.random() * 2, 0.5 + Math.random() * 2, 0.2 + Math.random()];
	fixedCurve.c = [1 + Math.random() * 3, 0.2 + Math.random()];
};

mgStart.onclick = () => {
	if (miniGame.active) {
		miniGame.active = false;
		mgStart.textContent = 'Start';
		mgStart.style.background = '#28a745';
		mgStatus.textContent = 'Cancelled';
		return;
	}

	miniGame.active = true;
	miniGame.timeLeft = parseFloat(mgTime.value);
	miniGame.totalTime = miniGame.timeLeft;
	miniGame.hits = 0;
	miniGame.trackTime = 0;
	mgStart.textContent = 'Stop';
	mgStart.style.background = '#dc3545';

	// Reset stats for clean run
	shots = 0; hits = 0; hitFX.clear();
	addTargets();
	updateStats();
};

function forwardDir() {
	const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
	const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
	return normalize([-sy * cp, sp, -cy * cp]);
}

function getShape() {
	const s = shapeEl.value;
	if (s === 'mixed') return Math.random() > 0.5 ? 'sphere' : 'cube';
	return s;
}

function addTargets() {
	targets.length = 0;
	gridDefinitions = [];
	const mode = placementSelect.value;
	const r = parseFloat(targetSize.value);

	if (mode === 'grid') {
		const rows = parseInt(gridRows.value) || 3;
		const cols = parseInt(gridCols.value) || 4;
		const maxTargets = rows * cols;
		const spacing = parseFloat(gridSpacing.value) || 1.5;

		// Generate all grid slots - centered on wall
		const centerY = (rows - 1) * spacing / 2;
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < cols; i++) {
				const x = (i - (cols - 1) / 2) * spacing;
				const y = j * spacing - centerY;
				const z = -10;
				gridDefinitions.push({ pos: [x, y, z], shape: getShape() });
			}
		}

		// Determine how many targets to spawn
		let count = parseInt(targetCount.value) || maxTargets;
		count = Math.max(1, Math.min(count, maxTargets));
		targetCount.value = count; // Update UI to reflect clamp

		// Pick 'count' random unique slots
		const indices = Array.from({ length: maxTargets }, (_, i) => i);
		// Shuffle indices
		for (let i = indices.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[indices[i], indices[j]] = [indices[j], indices[i]];
		}

		for (let i = 0; i < count; i++) {
			const idx = indices[i];
			const def = gridDefinitions[idx];
			targets.push({
				pos: def.pos,
				radius: r,
				alive: true,
				respawn: 0,
				shape: def.shape,
				gridIndex: idx // Remember which slot this target occupies
			});
		}

	} else if (mode === 'circle') {
		const slots = parseInt(circleSlots.value) || 12;
		const radius = parseFloat(circleRadius.value) || 4.5;

		// Generate circle slots
		for (let i = 0; i < slots; i++) {
			const theta = (i / slots) * Math.PI * 2;
			const x = Math.cos(theta) * radius;
			const y = 1.5 + Math.sin(theta) * radius;
			const z = -10;
			gridDefinitions.push({ pos: [x, y, z], shape: getShape() });
		}

		// Determine how many targets to spawn
		let count = parseInt(targetCount.value) || slots;
		count = Math.max(1, Math.min(count, slots));
		targetCount.value = count;

		// Pick 'count' random unique slots
		const indices = Array.from({ length: slots }, (_, i) => i);
		// Shuffle indices
		for (let i = indices.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[indices[i], indices[j]] = [indices[j], indices[i]];
		}

		for (let i = 0; i < count; i++) {
			const idx = indices[i];
			const def = gridDefinitions[idx];
			targets.push({
				pos: def.pos,
				radius: r,
				alive: true,
				respawn: 0,
				shape: def.shape,
				gridIndex: idx
			});
		}
	} else if (mode === 'random') {
		let count = parseInt(targetCount.value) || 15;
		count = Math.max(1, Math.min(count, 50)); // Cap random mode at 50
		targetCount.value = count;

		for (let i = 0; i < count; i++) {
			const x = (Math.random() - 0.5) * 14;
			const y = 0.5 + Math.random() * 5;
			const z = -10;
			targets.push({ pos: [x, y, z], radius: r, alive: true, respawn: 0, shape: getShape() });
		}
	} else if (mode === 'tracking') {
		// Single target for tracking
		targets.push({ pos: [0, 1.5, -10], radius: r, alive: true, respawn: 0, shape: 'sphere' });
		// Force immediate new curve generation
		trackingState.startTime = -100;
	}
}
addTargets();
updateStats();

function rayHitSphere(ro, rd, center, r) {
	const oc = subtract(ro, center);
	const b = dot(oc, rd);
	const c = dot(oc, oc) - r * r;
	const h = b * b - c;
	if (h < 0) return null;
	const t = -b - Math.sqrt(h);
	return t > 0 ? t : null;
}

function shoot() {
	shots++;
	playGunShot();
	let best = null, bestT = 1e9;
	const ro = camera.pos.slice();
	const rd = forwardDir();
	targets.forEach((t, idx) => {
		if (!t.alive) return;
		const hitT = rayHitSphere(ro, rd, t.pos, t.radius);
		if (hitT && hitT < bestT) { bestT = hitT; best = idx; }
	});
	if (best !== null) {
		hits++;
		if (miniGame.active && placementSelect.value !== 'tracking') {
			miniGame.hits++;
		}
		const t = targets[best];
		if (placementSelect.value !== 'tracking') {
			t.alive = false;
			t.respawn = parseFloat(respawnEl.value);
		}
		hitFX.set(t, 0.3);
		playHitSound();
	}
	recoil = Math.min(RECOIL_MAX, recoil + RECOIL_IMPULSE);
	updateStats();
}

function updateStats() {
	const acc = shots === 0 ? 0 : Math.round((hits / shots) * 100);
	statsEl.textContent = `Shots: ${shots} · Hits: ${hits} · Acc: ${acc}%`;
}

resetBtn.onclick = () => { shots = 0; hits = 0; addTargets(); hitFX.clear(); updateStats(); };

function Scene() {
	const sphereMesh = Shape.sphereMesh(30, 18);
	const cubeMesh = Shape.cubeMesh();
	const floorMesh = cubeMesh;
	const wallMesh = cubeMesh;

	let lastTime = performance.now() / 1000;

	mouse.drag = (dx, dy) => {
		const sens = parseFloat(sensEl.value) * 2.2;
		camera.yaw -= dx * sens;
		camera.pitch += dy * sens;
		const clamp = Math.PI / 2 - 0.05;
		camera.pitch = Math.max(-clamp, Math.min(clamp, camera.pitch));
	};
	mouse.down = () => shoot();

	function viewMatrix() {
		const t = move(resize(camera.pos, -1));
		// Camera stays stable; recoil only animates gun model below.
		return mxm(turnX(-camera.pitch), mxm(turnY(-camera.yaw), t));
	}

	function drawWith(mode, mesh, m, color) {
		setUniform('1i', 'uMode', mode);
		drawObj(mesh, m, color);
	}

	this.update = () => {
		const now = performance.now() / 1000;
		const dt = now - lastTime; lastTime = now;
		recoil = Math.max(0, recoil - dt * RECOIL_DECAY);
		setUniform('1f', 'uTime', now);
		setUniform('1f', 'uAspect', canvas.width / canvas.height);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0.05, 0.06, 0.09, 1);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		autodraw = false;

		// Mini Game Logic
		if (miniGame.active) {
			miniGame.timeLeft -= dt;
			if (miniGame.timeLeft <= 0) {
				miniGame.active = false;
				miniGame.timeLeft = 0;
				mgStart.textContent = 'Start';
				mgStart.style.background = '#28a745';

				const mode = placementSelect.value;
				if (mode === 'tracking') {
					const pct = Math.round((miniGame.trackTime / miniGame.totalTime) * 100);
					const goal = parseInt(mgGoal.value);
					mgStatus.textContent = pct >= goal ? `WIN! Tracked ${pct}%` : `LOSE! Tracked ${pct}%`;
				} else {
					const goal = parseInt(mgGoal.value);
					mgStatus.textContent = miniGame.hits >= goal ? `WIN! Hits: ${miniGame.hits}` : `LOSE! Hits: ${miniGame.hits}`;
				}
			} else {
				const mode = placementSelect.value;
				if (mode === 'tracking') {
					// Check tracking
					const ro = camera.pos.slice();
					const rd = forwardDir();
					const t = targets[0];
					if (t) {
						const hit = rayHitSphere(ro, rd, t.pos, t.radius);
						if (hit) miniGame.trackTime += dt;
					}
					const pct = Math.round((miniGame.trackTime / (miniGame.totalTime - miniGame.timeLeft)) * 100);
					mgStatus.textContent = `Time: ${miniGame.timeLeft.toFixed(1)}s | Track: ${pct}%`;
				} else {
					mgStatus.textContent = `Time: ${miniGame.timeLeft.toFixed(1)}s | Hits: ${miniGame.hits}/${mgGoal.value}`;
				}
			}
		}

		// Tracking Mode Movement
		if (placementSelect.value === 'tracking' && targets.length > 0) {
			const t = targets[0];

			if (trackMode.value === 'fixed') {
				const time = now * 0.8;
				const { a, b, c } = fixedCurve;
				t.pos[0] = Math.sin(time) * a[0] + Math.sin(time * a[1]) * 2;
				t.pos[1] = 1.5 + Math.cos(time * b[0]) * b[1] + Math.sin(time * b[2]) * 0.5;
				t.pos[2] = -10;
			} else {
				if (now > trackingState.startTime + trackingState.duration) {
					// Generate new curve
					trackingState.startTime = now;
					trackingState.duration = 1.0 + Math.random() * 2.0; // 1-3 seconds

					// Start from current position
					trackingState.p0 = t.pos.slice();

					// Random end point within volume
					// X: -6 to 6, Y: 0.5 to 4.5, Z: -10 (fixed)
					trackingState.p3 = [
						(Math.random() - 0.5) * 12,
						0.5 + Math.random() * 4.0,
						-10
					];

					// Control points (random offsets from start/end)
					trackingState.p1 = [
						trackingState.p0[0] + (Math.random() - 0.5) * 6,
						trackingState.p0[1] + (Math.random() - 0.5) * 6,
						-10
					];
					trackingState.p2 = [
						trackingState.p3[0] + (Math.random() - 0.5) * 6,
						trackingState.p3[1] + (Math.random() - 0.5) * 6,
						-10
					];
				}

				// Cubic Bezier Evaluation
				const u = (now - trackingState.startTime) / trackingState.duration;
				const u2 = u * u, u3 = u2 * u;
				const i = 1 - u, i2 = i * i, i3 = i2 * i;

				for (let k = 0; k < 3; k++) {
					t.pos[k] = i3 * trackingState.p0[k] +
						3 * i2 * u * trackingState.p1[k] +
						3 * i * u2 * trackingState.p2[k] +
						u3 * trackingState.p3[k];
				}
			}

			// Continuous Fire Logic for Tracking
			if (mouse.isDown) {
				const ro = camera.pos.slice();
				const rd = forwardDir();
				const hit = rayHitSphere(ro, rd, t.pos, t.radius);
				if (hit) {
					// Throttle hit sound to ~10Hz
					if (!t.lastHitTime || now - t.lastHitTime > 0.1) {
						playHitSound();
						t.lastHitTime = now;
						hitFX.set(t, 0.3);
					}
				}
			}
		}

		// Update timers and handle respawn relocation
		targets.forEach(t => {
			if (!t.alive) {
				t.respawn -= dt;
				if (t.respawn <= 0) {
					t.alive = true;
					hitFX.delete(t);

					// Relocate logic
					const mode = placementSelect.value;
					if (mode === 'random') {
						const x = (Math.random() - 0.5) * 14;
						const y = 0.5 + Math.random() * 5;
						t.pos = [x, y, -10];
						t.shape = getShape();
					} else if ((mode === 'grid' || mode === 'circle') && gridDefinitions.length > 0) {
						// Find all currently occupied grid indices
						const occupied = new Set();
						targets.forEach(ot => {
							if (ot.alive || (ot !== t && ot.respawn > 0)) {
								if (ot.gridIndex !== undefined) occupied.add(ot.gridIndex);
							}
						});

						// Find available slots
						const available = [];
						for (let i = 0; i < gridDefinitions.length; i++) {
							if (!occupied.has(i)) available.push(i);
						}

						if (available.length > 0) {
							const newIdx = available[Math.floor(Math.random() * available.length)];
							const def = gridDefinitions[newIdx];
							t.pos = def.pos;
							t.shape = getShape();
							t.gridIndex = newIdx;
						}
					}
				}
			}
		});
		for (const [t, time] of [...hitFX.entries()]) {
			const nt = time - dt;
			if (nt <= 0) hitFX.delete(t); else hitFX.set(t, nt);
		}

		const view = viewMatrix();
		const targetMode = parseInt(targetSelect.value, 10);

		// Back wall - expanded to cover entire scene
		let m = mxm(view, mxm(move(0, 0, -12), scale(50, 12, 0.4)));
		drawWith(0, wallMesh, m, wallColor);

		// Targets
		targets.forEach(t => {
			const fx = hitFX.get(t) || 0;
			if (!t.alive && fx === 0) return;
			const s = t.radius * (t.alive ? 1 : Math.max(0.2, fx / 0.3));
			let obj = mxm(view, mxm(move(...t.pos), scale(s * (t.shape === 'cube' ? 0.8 : 1))));

			// Determine color
			let color;
			if (targetMode === 0) { // Lambert uses custom color
				color = hexToRgb(colorEl.value);
			} else {
				color = t.shape === 'cube' ? [0.9, 0.55, 0.35] : [0.6, 0.9, 1.0];
			}

			drawWith(targetMode, t.shape === 'cube' ? cubeMesh : sphereMesh, obj, color);
		});

		const recoilOffsetY = recoil * RECOIL_OFFSET_Y;
		const recoilOffsetZ = recoil * RECOIL_OFFSET_Z;
		const recoilTilt = recoil * RECOIL_TILT;

		if (pistolMesh) {
			const s = (PISTOL_BASE_SCALE / pistolSize);
			const base = move(PISTOL_POS.x, PISTOL_POS.y + recoilOffsetY, PISTOL_POS.z + recoilOffsetZ);
			// Remove view matrix so gun is attached to camera (camera space)
			const model = mxm(base, mxm(turnX(PISTOL_BASE_ROT_X + recoilTilt), mxm(turnY(PISTOL_BASE_ROT_Y), mxm(scale(s), move(resize(pistolCenter, -1))))));
			drawWith(0, pistolMesh, model, gunColor);
		} else {
			// Fallback procedural gun until model loads
			let gunHandle = mxm(move(0.35, -0.65 + recoilOffsetY, -1.0 + recoilOffsetZ), mxm(turnX(0.2 + recoilTilt), scale(0.08, 0.2, 0.08)));
			drawWith(0, cubeMesh, gunHandle, gunColor);

			let gunBody = mxm(move(0.35, -0.5 + recoilOffsetY, -1.2 + recoilOffsetZ), mxm(turnX(recoilTilt), scale(0.08, 0.08, 0.3)));
			drawWith(0, cubeMesh, gunBody, gunColor);

			let gunBarrel = mxm(move(0.35, -0.5 + recoilOffsetY, -1.55 + recoilOffsetZ), mxm(turnX(recoilTilt), scale(0.03, 0.03, 0.15)));
			drawWith(0, cubeMesh, gunBarrel, gunColor);

			let gunSight = mxm(move(0.35, -0.41 + recoilOffsetY, -1.45 + recoilOffsetZ), mxm(turnX(recoilTilt), scale(0.01, 0.02, 0.01)));
			drawWith(0, cubeMesh, gunSight, [1, 0, 0]);
		}
	};
}

async function init() {
	const vs = await fetch('shader/vert.glsl').then(r => r.text());
	const fs = await fetch('shader/frag.glsl').then(r => r.text());
	loadPistolModel();
	loadGunShot();
	loadHeadshot();
	const scene = new Scene();
	scene.vertexShader = vs;
	scene.fragmentShader = fs;
	gl_start(canvas, scene);
}

init();

function updateLayoutPositions() {
	const mode = placementSelect.value;
	const r = parseFloat(targetSize.value);
	if (mode === 'grid') {
		const rows = parseInt(gridRows.value) || 3;
		const cols = parseInt(gridCols.value) || 4;
		const spacing = parseFloat(gridSpacing.value) || 1.5;

		if (gridDefinitions.length === rows * cols) {
			let idx = 0;
			const centerY = (rows - 1) * spacing / 2;
			for (let j = 0; j < rows; j++) {
				for (let i = 0; i < cols; i++) {
					const x = (i - (cols - 1) / 2) * spacing;
					const y = j * spacing - centerY;
					const z = -10;
					if (gridDefinitions[idx]) gridDefinitions[idx].pos = [x, y, z];
					idx++;
				}
			}
		}
	} else if (mode === 'circle') {
		const slots = parseInt(circleSlots.value) || 12;
		const radius = parseFloat(circleRadius.value) || 4.5;

		if (gridDefinitions.length === slots) {
			for (let i = 0; i < slots; i++) {
				const theta = (i / slots) * Math.PI * 2;
				const x = Math.cos(theta) * radius;
				const y = 1.5 + Math.sin(theta) * radius;
				const z = -10;
				if (gridDefinitions[i]) gridDefinitions[i].pos = [x, y, z];
			}
		}
	}

	// Update active targets
	targets.forEach(t => {
		if (t.gridIndex !== undefined && gridDefinitions[t.gridIndex]) {
			t.pos = gridDefinitions[t.gridIndex].pos;
		}
	});
}

addTargets();
