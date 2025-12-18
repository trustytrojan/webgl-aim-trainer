#version 300 es

precision highp float;
in vec3 vPos, vNor;
out vec4 fragColor;
uniform vec3 uColor;
uniform float uTime;
uniform int uMode;

// ============================================================================
// PERFORMANCE TUNING CONSTANTS
// ============================================================================
// Higher values = better quality but slower performance
// Recommended ranges: TURBULENCE_OCTAVES: 2-8, FRACTAL_OCTAVES: 2-9

const int TURBULENCE_OCTAVES = 4;  // Octaves for turbulence (abs noise layers)
const int FRACTAL_OCTAVES = 5;     // Octaves for fractal (smooth noise layers)

// Energy shader constants
const float ENERGY_SCALE = 0.8;           // Overall texture scale
const float ENERGY_FLOW1_SCALE = 1.5;     // First flow layer detail
const float ENERGY_FLOW2_SCALE = 2.0;     // Second flow layer detail  
const float ENERGY_DETAIL_SCALE = 3.0;    // Fine detail scale
const float ENERGY_CORE_SCALE = 4.0;      // Core pattern scale
const float ENERGY_CRACKLE_SCALE = 15.0;  // Crackle effect scale

// Lava shader constants
const float LAVA_SCALE = 0.4;            // Overall texture scale
const float LAVA_TURB1_SCALE = 2.0;      // First turbulence layer
const float LAVA_TURB2_SCALE = 4.0;      // Second turbulence layer
const float LAVA_FLOW_SCALE = 1.5;       // Flow pattern scale
const float LAVA_CRACKLE_SCALE = 15.0;   // Crackle effect scale

// ============================================================================

// Noise function
vec3 _s(vec3 i)
{
	return cos(5. * (i + 5. * cos(5. * (i.yzx + 5. * cos(5. * (i.zxy + 5. * cos(5. * i)))))));
}
float _t(vec3 i, vec3 u, vec3 a)
{
	return dot(normalize(_s(i + a)), u - a);
}
float noise(vec3 p)
{
	vec3 i = floor(p), u = p - i, v = 2. * mix(u * u, u * (2. - u) - .5, step(.5, u));
	return mix(mix(mix(_t(i, u, vec3(0., 0., 0.)), _t(i, u, vec3(1., 0., 0.)), v.x), mix(_t(i, u, vec3(0., 1., 0.)), _t(i, u, vec3(1., 1., 0.)), v.x), v.y), mix(mix(_t(i, u, vec3(0., 0., 1.)), _t(i, u, vec3(1., 0., 1.)), v.x), mix(_t(i, u, vec3(0., 1., 1.)), _t(i, u, vec3(1., 1., 1.)), v.x), v.y), v.z);
}

float turbulence(vec3 P)
{
	float f = 0., s = 1.;
	for (int i = 0; i < TURBULENCE_OCTAVES; i++)
	{
		f += abs(noise(s * P)) / s;
		s *= 2.;
		P = vec3(.866 * P.x + .5 * P.z, P.y + 100., -.5 * P.x + .866 * P.z);
	}
	return f;
}

float fractal(vec3 P)
{
	float f = 0., s = 1.;
	for (int i = 0; i < FRACTAL_OCTAVES; i++)
	{
		f += noise(s * P) / s;
		s *= 2.;
		P = vec3(.866 * P.x + .5 * P.z, P.y + 100., -.5 * P.x + .866 * P.z);
	}
	return f;
}

// Procedural texture options for targets

vec3 stripes(vec3 p)
{
	float s = 0.5 + 0.5 * sin(10.0 * p.x + uTime * 3.0);
	return mix(uColor * 0.4, uColor * 1.4, s);
}

vec3 noisy(vec3 p)
{
	float n = noise(p * 3.5 + vec3(uTime * 0.5, 0., 0.));
	float glow = smoothstep(0.2, 0.8, n);
	return mix(uColor * 0.5, vec3(1.05, 1.1, 1.25), glow);
}

vec3 pulse(vec3 p)
{
	float r = length(p.xy);
	float w = 0.5 + 0.5 * sin(12.0 * r - uTime * 6.0);
	return mix(uColor * 0.2, uColor * 1.5, w);
}

vec3 energy(vec3 pos)
{
	vec3 p = pos * ENERGY_SCALE;
	vec3 flow1 = p + vec3(uTime * 0.3, -uTime * 0.2, uTime * 0.15);
	vec3 flow2 = p + vec3(-uTime * 0.2, uTime * 0.25, -uTime * 0.1);

	float energy1 = fractal(flow1 * ENERGY_FLOW1_SCALE);
	float energy2 = fractal(flow2 * ENERGY_FLOW2_SCALE);
	float detail = turbulence(p * ENERGY_DETAIL_SCALE + vec3(uTime * 0.1, 0., 0.));

	float intensity = energy1 * 0.5 + energy2 * 0.3 + detail * 0.2;
	float veins = abs(sin(10. * energy1 + uTime));
	veins = pow(veins, 3.0);
	float pulse = 0.5 + 0.5 * sin(uTime * 2.5 + intensity * 8.);
	float cores = pow(abs(noise(p * ENERGY_CORE_SCALE + vec3(0., uTime * 0.5, 0.))), 4.);
	float pattern = intensity + veins * 0.4 + cores * pulse * 0.3;
	pattern = clamp(pattern, 0., 1.);
	vec3 darkColor = vec3(0.0, 0.1, 0.2);
	vec3 midColor = vec3(0.0, 0.4, 0.7);
	vec3 brightColor = vec3(0.3, 0.9, 1.0);
	vec3 glowColor = vec3(0.7, 1.0, 1.0);
	vec3 color;
	if (pattern < 0.4)
	{
		color = mix(darkColor, midColor, pattern / 0.4);
	}
	else if (pattern < 0.7)
	{
		color = mix(midColor, brightColor, (pattern - 0.4) / 0.3);
	}
	else
	{
		color = mix(brightColor, glowColor, (pattern - 0.7) / 0.3);
	}
	float lines = abs(sin(20. * (energy1 + energy2) - uTime * 3.));
	lines = smoothstep(0.8, 0.95, lines);
	color += brightColor * lines * 0.6;
	float crackle = pow(abs(noise(p * ENERGY_CRACKLE_SCALE + vec3(uTime * 2., 0., 0.))), 5.);
	color += glowColor * crackle * 0.4;
	return color;
}

vec3 lava(vec3 pos)
{
	vec3 p = pos * LAVA_SCALE + vec3(0., uTime * 0.15, uTime * 0.08);
	float turb1 = turbulence(LAVA_TURB1_SCALE * p);
	float turb2 = turbulence(LAVA_TURB2_SCALE * p + vec3(uTime * 0.2, 0., 0.));
	float flow = fractal(p * LAVA_FLOW_SCALE + vec3(0., uTime * 0.1, 0.));
	float heat = turb1 * 0.6 + turb2 * 0.3 + flow * 0.4;
	heat = clamp(heat, 0., 1.);
	float pulse = 0.5 + 0.5 * sin(uTime * 2.0 + turb1 * 10.);
	heat = mix(heat, 1., pulse * 0.3 * pow(turb2, 2.));
	vec3 darkLava = vec3(0.1, 0.0, 0.0);
	vec3 redLava = vec3(0.8, 0.1, 0.0);
	vec3 orangeLava = vec3(1.0, 0.4, 0.0);
	vec3 yellowLava = vec3(1.0, 0.9, 0.2);
	vec3 whiteLava = vec3(1.2, 1.1, 0.8);
	vec3 color;
	if (heat < 0.3)
	{
		color = mix(darkLava, redLava, heat / 0.3);
	}
	else if (heat < 0.6)
	{
		color = mix(redLava, orangeLava, (heat - 0.3) / 0.3);
	}
	else if (heat < 0.85)
	{
		color = mix(orangeLava, yellowLava, (heat - 0.6) / 0.25);
	}
	else
	{
		color = mix(yellowLava, whiteLava, (heat - 0.85) / 0.15);
	}
	float crackle = pow(abs(noise(LAVA_CRACKLE_SCALE * p + vec3(uTime, 0., 0.))), 3.);
	color += vec3(1., 0.8, 0.3) * crackle * 0.5;
	return color;
}

void main()
{
	vec3 N = normalize(vNor);
	float c = 0.12 + max(0., dot(vec3(0.4, 0.6, 0.8), N)) + max(0., dot(vec3(-0.5), N)) * 0.35;
	vec3 base = uColor;
	if (uMode == 1)
		base = stripes(vPos);
	else if (uMode == 2)
		base = noisy(vPos);
	else if (uMode == 4)
		base = pulse(vPos);
	else if (uMode == 5)
		base = energy(vPos);
	else if (uMode == 6)
		base = lava(vPos);
	fragColor = vec4(sqrt(base * c), 1.0);
}
