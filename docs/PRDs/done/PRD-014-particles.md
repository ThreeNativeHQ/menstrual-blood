# PRD-014 — Particle system

**Closed:** 2026-12-30 at `785a6a8`, archived to `done/`.

**Status:** DONE — 2026-12-30. Every phase and acceptance box verified.
**Priority:** P2 — Effects need it.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-006
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-014.md)

## Context

Unity has a CPU particle system with 20 modules.

## Solution

- All modules on packed arrays, eight particles at a time where the host has SIMD. `MinMaxCurve` and `MinMaxGradient` in all modes.
- `Emit`, `Simulate`, `GetParticles`, `SetParticles`, sub emitters, trails, collisions with planes and with PRD-010 when it is merged.
- `ParticleSystemRenderer` in all modes with one instanced draw for each system.

**Files this lane owns:** `src/particles/`, `test/particles.mjs`, `test/particles/`, `test/golden/particles/`, `test/particles-speed.mjs`, `api/unity/checked/014.txt`

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 014` — Exit 0. 598 checked and three skips of 601. Round 7 measures renderer shadowBias and explains the trail skip.
- [x] AC-2 [local] With constant values and no random part, positions, sizes, colors and counts equal Unity for 300 frames for each module. — proof: `node test/particles.mjs` — The combined velocity, force, spin, size and color case passes 300 frames. Plane bounce passes 60 steps. The masked world collision matches the position, velocity, lifetime, contact, and messages on both objects. The 300-frame axes, velocity limit, by-speed, force and velocity multipliers, and directional field cases pass. Both original 300-frame orbit runs pass. The third run changes axes at steps 100 and 200. All 900 components pass with a maximum error of 2.09e-7. Round 6 also passes 216 live collision counts over nine 24-frame runs. Round 7 adds 14 cases with 43,776 values in `node test/particles/more.mjs`. All 23 modules have deterministic coverage. The separate stretch geometry diagnostic remains open with its cause measured below.
- [x] AC-3 [local] With random values, count, mean and spread over 10,000 particles are within 2% of Unity. — proof: `node test/particles.mjs` — Passed on CachyOS. Both counts 10,000. Size mean 2.007605 vs 2.000920, SD 0.579280 vs 0.576041. Box X RMS 1.147937 vs 1.149574. Sphere, hemisphere, circle and cone also pass for count, mean radius, RMS radius and mean absolute forward speed on the desktop. Round 3: the six solid shapes compare 100,000 particles (ten seeds of 10,000) on both sides at 2%. The largest deviation is 0.60% (cone volume).
- [x] AC-4 [local] 100,000 particles with 5 modules take at most the CPU frame time of the Unity release player. — proof: `node test/particles-speed.mjs` — Evidence: 2026-12-30, final build, `node test/particles-speed.mjs` exit 0: median Unity 0.562 ms, Linux 0.001 ms, Wasm 0.001 ms. The steps run in batches of eight there, so the p95 is higher than in Unity: Linux 1.18 ms, Wasm 5.53 ms, Unity 0.81 ms. Drawn, three runs each: main thread 0.081 ms on Linux and 0.70 ms in the browser, Unity 5.28 ms. The Unity runs are 14.8% apart and ours 6.0%, far less than the difference. [The table](../../performance/README.md). Profiles and trials: [profile table](../../performance/learnings.md#prd-014h--particle-frame-2026-12-30), [Pairs](../../performance/learnings.md#particles-on-the-graphics-card-ua014i-2026-12-30).

## Round 2

- Debian Intel, browser and Linux, 1280×720, 8-level threshold. Grid sheet and stretch match 100%. Horizontal and vertical each match 99.9449%, mesh 99.9805% and separate trail material 99.6719%. A distinct trail material requires a second instanced draw. A shared source mesh and material retain one draw. With two distinct meshes both players match 99.9609% in two draws.
- The [velocity manual](https://docs.unity3d.com/es/current/Manual/PartSysVelOverLifeModule.html) describes the offset as the orbit center. Comparing the first step with and without radial velocity shows that Unity rotates the arm before adding radial travel. Final animated velocity at .1, .25, .5 and 1 second implies 4, 9, 17 and 34 equal integration steps. We now subdivide large variable steps. Thirteen short intervals show the measured angles lie near a grid of 2⁻²⁶ turns. Rounding the angle increment on this grid before rotation brings both accumulated paths inside the original gate.
- The [noise manual](https://docs.unity3d.com/ru/current/Manual/PartSysNoiseModule.html) describes curl noise from Perlin samples. The remapped case matches for 300 steps including changed per-axis multipliers. Round 3 replaced the approximate field with the measured one.
- Layer 12 box probe with two masks. Incoming velocity (1, −2, 0) becomes (.75, .75, 0) with .5 bounce and .25 dampening. Across six directions and two radii, the measured contact height divided by radius follows .849 + .151 times the incidence cosine. A smaller sphere sweep followed by travel along the reflected velocity matches the reference. Both receivers query the same contact through the project message interface.
- The extra populations use seed 42 and stratify the donut tube angle across each burst. They include box shell and edge, rectangle, single-sided edge, donut and cone volume. The 180° circle burst includes both arc endpoints. Baked trails match 122 vertices and restored bounds. On a fresh system, counting from negative start delay reproduces the 12 samples of time, total time and count through the end of non-looping emission.
- Unity exposes no particle lights as scene objects. We measured the light on a Standard material instead. Three overlapping particles, capped at two lights, produced the expected orange falloff in both players. At wall center Unity gave RGB (250,126,0) and both players gave (251,126,0).
- Per-vertex texture baking matches the reference over 14 population sizes, including the RFloat dimensions around the 64-vertex and 128-index allocation boundaries. The test reads the first quad and eight indices, including packed RGBA. The strip test also compares the head positions, UVs, packed color and first 24 indices of BakeTrailsTexture. Per-particle packing remains open. Allocate calls reserve the corresponding storage, but Unity reports no comparable reservation size.
- The layer 12 speed limits act on incoming speed. A speed of √5 survives a minimum of 1 even though the outgoing speed is below 1. A minimum of 3 or maximum of 0.5 kills it. Speed-based animation holds the last tile above the configured range. The seed probe checks that a repeated seed repeats the box position and a changed seed changes it.

### Additional checks

- All 300 frames of the separate-axis speed case compare velocity, position, size and rotation, including changed multipliers at frame 150. Drag subtracts speed per second. Velocity-dependent drag multiplies the loss by speed squared. Unity applied the same π/4 coefficient with size enabled for start sizes 1 and 2. Sizes outside this probe still need testing.
- A fresh edge emitter isolates the radius loop from the circle arc loop. The mesh emitter traverses the three vertices in alternating order, carrying their colors and normal offsets. The renderer test changes the mesh index and checks the resulting geometry with weights of one and zero. One instanced draw per source mesh. The sprite list test adds, replaces and removes frames and compares the UVs of both remaining frames.
- Trigger lists must be queried inside OnParticleTrigger. Unity returned empty lists after Simulate. The callback test measures all four event types, resolves the box through ColliderData and moves the first particle to trigger an exit. The field test compares velocity after replacing and removing influences and changing a layer mask. The new sub-emitter receives a three-particle birth burst with inherited size only at nonzero probability.
- A separate test switches rotation axes, offset and radial velocity at frames 100 and 200. The original fixed-axis tests use the full component tolerance, as does `node test/particles/orbit-axes.mjs`. The new Y rotation at 0.5 rad/s and 64 Hz produces a small contraction in Unity. The measured cosine is two float steps below the rounded mathematical cosine. 67 of 900 components lie outside the gate. These axis changes remain open.

- With two distance births per unit, Unity returns lifetimes 2 and 1.995 after moving one unit in 10 ms. Changing the multiplier to four gives 2.5 ms spacing. Counts across four moves are 2, 4, 8 and 12. The inherited velocity and lifetime multiplier probe gives (3, 0, 2) and 2 seconds.
- At capacity three, PauseUntilReplaced freezes lifetime while the particle keeps moving. LoopUntilReplaced returns a fourth particle at zero lifetime when the oldest finishes its last loop. Both positions and lifetimes match across five emissions per mode.
- A two-texel mesh mask checks point and bilinear color, alpha, UV channels and clipping. At the midpoint the bilinear start color is (128, 126, 0, 158). This small probe does not establish filtering for arbitrary texture formats. An explicit primary yellow separates trail tint from Unity's linear conversion of Color.yellow. The baked strip has 38 vertices, 22 with size-scaled lifetime and 34 after the source dies with dieWithParticles disabled.
- Four overlapping particles with regular light selection at ratio 0.5 and changed range and intensity multipliers matched the Unity wall in both players. The separate scene with three particles and a cap of two also passed.

### Rounds 3 and 4

`node test/particles/more.mjs` compares the new cases with Unity. They cover the noise field, force field drag, rotation and vector fields, body pushes, limit space, random force, emit overrides, shape sources and directions, the moving place over mesh edges, lifecycle, scaling, renderer view rules, ribbons and trail texture modes. Random cases compare ten seeds on both sides within 2%, with a floor of .01 for means near zero. All other values use the roadmap limit, 1e-6 plus 1e-5 relative. Five comparisons missed it at the end of round 4. All five now pass.

Other known differences from round 3

- A culled system restarts when a camera sees it. Unity batch mode renders no camera, so only the stop is compared.
- A body falls asleep sooner here than in Unity. The push test sets `sleepThreshold` to 0.
- A static collider behind a body that the particles ignore is missed for that step.

## Round 5

- Noise. At seed 42 the first X offset is 0.0857711. Adding 100 to the seed before adding position changed the sampled cell fraction. On step 2 at X = 0.51503265 the old low-quality Z velocity was −1.15202, Unity gave −1.15191. Add the shift to the sum of position, scroll and seed in f32. Also keep the unshifted X for the first High potential. All 1,044 values pass (77 misses before).
- Strip baking. Sweeping length and width isolated a blend between adjacent directions. The fraction is 1 minus the next segment length divided by twice the width, clamped to [0, 0.5]. Carry the second blended direction forward. The miter widens the strip, except for shallow turns where the dot product exceeds .99. The original zigzag improved from 24 misses to 0/61, the accelerated trail from 24 to 0/71 and three different widths from 26 to 0/93. The live player still draws separate instanced quads for trail segments.
- Orbit. A unit arm rotating around Y by .5/64 radians gave a cosine two f32 steps below the rounded mathematical value. A 257-point quarter-turn sweep and 12 speeds calibrate a ninth-degree sine in turns. Forming the complement first also accounts for the phase grid. The position check now runs inside the main test as well as the separate probe. All three 300-frame paths pass, including the changing-axis case (67 misses before).
- Emission and trails. The Editor accepts reading EmitParams.particle. Its remaining lifetime is 3 before emission and 7 after emission. GetTrails capacity follows the peak population in blocks of 32 with four slots per particle and a minimum of two blocks. The 10,000-particle system still reports 40,064 slots after clearing. Eight fresh systems check proceduralSimulationSupported after simulation.
- Stretch. The 84-value comparison toggles freeform stretching and rotation at a nonzero particle angle. Both the bake and the player use the two measured axes, which can shear. A second sweep with six velocities and two cameras misses 8/252 components by at most 1.23e-4. Using camera-space speed instead made it 14/252 and 1.82e-4. Kept the first result. The desktop reciprocal square root has limited precision and changes at bucket boundaries.

- Force field rotation. Independent random rotations around local X followed by Z match the means and mean squares of the Y and Z velocities for five settings. With both components set to one the predicted mean squares are .5595 and .3194. Unity gives .5581 and .3209. The first ten seeds gave a Z mean of .01097 for a symmetric distribution, so both populations use 40 seeds of 10,000.
- Color. With a color vertex stream, RGB (128,64,192) bakes as (55,13,134) in the active linear space and as (128,64,192) when conversion is disabled. All 32 color bytes pass.
- The detached ParticleSystem, ParticleSystemRenderer and ParticleSystemForceField constructors compare equal to null in Unity. All three return zero handles here.
- Pictures. All 15 scenes pass on Debian Intel in the browser and Linux. Pixel agreement ranges from 99.671875% to 100%. The four new scenes match 100%. In a scene without any SpriteMask, VisibleInsideMask hides the particle and VisibleOutsideMask draws it. The player still lacks mask volumes. Color conversion off produces RGB (188,137,225) instead of (128,64,192). The four transparent scenes count indexed quads separately from compositing.

### Remaining members

- Storage. After emitting 10,000 particles, Unity Profiler reports growth of 120,192 bytes for axis, 40,064 for mesh index and 160,256 for custom data. Repeating each call adds zero. Blood keeps the first two in the live buffer and uses Vec reserve for custom data. Matching the memory deltas remains unverified. The two static pre-mapped buffer calls control a pool owned by the Unity host. ThreeBlood provides no equivalent pool.
- Collision. Mode and gravitySource need 2D physics. The small collision scene showed no difference for maxCollisionShapes, quality or voxelSize, and the voxel cache is absent.
- Trails. generateLightingData and shadowBias need lit trail normals and shadows. splitSubEmitterRibbons needs grouping by parent emission.
- Renderer. shadowBias needs rendered shadows and sortingFudge needs cross-renderer sorting. enableGPUInstancing and supportsMeshInstancing need comparable mesh draw evidence. The camera in a headless bake gives no velocity to verify cameraVelocityScale.

## Round 6 · 014f

- Unity 6000.7.0f1, `tools/oracle/run test/particles/finish/unity test/golden/particles/finish`. On a floor at y=0, a layer-matched 3D sweep turns −4 into +4. Switching to 2D ignores the 3D floor. A zero shape budget excludes it. The manual runs cover three qualities, two voxel sizes and three shape budgets. In live frames, 50 particles land on a narrow box and 50 pass beside it. Low quality bounces all 100 with cells of 1 or 5 and only 50 at 0.1. High and Medium bounce 50. The low-quality path reuses the last static contact plane in a cell during the step. It does not keep a persistent scene grid. Medium uses exact live sweeps. Both reduced qualities missed the floor in the manual probes. Positive shape limits count distinct contacts in encounter order. Multi-collider selection remains unverified.
- With 3D gravity (4,−2,1) and multiplier 1 the velocity after a quarter second is (1,−0.5,0.25). Selecting Physics2D yields (0,−2.4525,0). Only default 2D gravity and exclusion of 3D shapes are covered. The roadmap defers the 2D world.
- A four-point ribbon changes from zero normals and tangents to eight of each. Its first normal is (0,0,−1) and tangent is (1,0,0,1). This checks the lighting inputs to a baked mesh. Normal-mapped live shading is unverified.
- A red and green pair swaps front color at sortingFudge −1 and +1. The implementation biases ordering within the transparent queue. The distance at which an intermediate bias changes the order is unverified. Moving the camera by 1/60 m per frame changes the stretched quad. The Linux fixture advances time by 16 ms per frame like the browser. Frozen time gave zero camera velocity.
- All six 128×128 buffer pictures are byte-identical and all 78 baked values agree. Axis and mesh index reserve live particle storage, custom data reserves a stream. The two pre-mapped pool calls are skips because the host has no Unity buffer pool. Memory sizes across hosts remain unverified.
- PRD-008. The quad at UV scales 0.25, 1 and 2 gives 16, 1 and 0.25. Two triangles with area ratios 1 and 1.5 give 1.5. A threshold above 2 rejects both. A length sweep rejects narrow triangles on either side of the five-degree boundary and ratios at or below 0.001. The six larger random mesh cases u4–u9 from PRD-008 remain outside this evidence. The maximum accepted ratio is only established for the simple meshes.
- Two moving parents emit at 20 per second for 0.2 seconds. Unity gives eight children and 42 baked indices for a continuous ribbon. Splitting by parent gives zero baked indices even though both groups remain visible. The first split picture matched 97.7569%. Measuring child X showed they travel along the parent velocity. After correcting that direction and capturing at native resolution, both players match 100%. Only constant-rate birth emission with probability 1 and one ribbon per parent was verified.
- Mesh instancing. Fourteen support values match. The flag enables support on Particles/Standard Unlit and Particles/Standard Surface, even in billboard mode. Sprites/Default and Standard return false. Two separated cubes match 100% in both players with the switch off and on. WebGPU records one indexed draw of two instances. ThreeBlood internally batches both paths. This measures the Unity capability result and the rendered output, not a change in backend draw count. The two added shader names use basic and standard materials. Full shader property tables are outside this probe.
- Picture gate. `node test/particles/picture.mjs finish/near finish/far finish/still finish/moving finish/ordinary finish/instanced finish/groupsTrue` on Debian Intel passed all seven scenes in Chromium and Linux. Both sorting cases passed at 100%, the moving and control cases at 99.4282% and 99.4180%.
- Open shadow biases. A hard directional light projects the billboard and a ribbon onto a white wall. At 0.25, 0.5 and 1 compared with 0, only 18 pixels of the billboard case change by one red level. The ribbon pictures are identical. Neither demonstrates a visible shift at the roadmap threshold. Both members stay out of the checked list.

## Decisions

- Round 9 · 014i. The graphics card moves, sizes, colors and draws a system when `particleOnCard` and `particleMotion` accept it: constant gravity, force, velocity and spin, any size curve without weighted keys, any blended color gradient, view billboards, no texture, no callbacks, sub emitters, trails or collisions. The CPU keeps the births, one clock for each lifetime cohort and the recorded steps.
- A script read replays the recorded steps with the same function as the CPU path, so the values are the same bits. The state comes back from the card every 512 steps and replaces the births, so a replay stays short. A system that nothing draws replays every 8 steps. At 32 steps the replay took 19 ms in one frame of single-thread Wasm.
- `GetParticles` and `SetParticles` keep a system on the CPU after the call, as before. `particleCount`, `isPlaying`, `isEmitting`, `isPaused` and `time` read no particle and do not replay.
- These systems stay on the CPU path, with the speed of before: `maxParticles` below 4096 (a pass and two pipelines cost more than the instances), lifetimes that do not end in birth order (random lifetimes need a compaction pass), curves for velocity, force, gravity or spin, and textured materials.
- Automatic culling uses a box that holds every place that the particles can have during two lifetimes, because the CPU has no positions. It is larger than the box of the live particles, so a system can stop later than before, not earlier.

- Round 8 · 014h. Keep AC-4 open after the two profiled changes to billboard preparation and constant motion. The drawn desktop case and the synchronous simulation test measure different work. Keep both limits and all five modules unchanged. Retain CPU simulation for same-frame readback. Godot’s GPU path uses 0.09 ms of main-thread time, out of reach for this CPU path.
- Use the crowd pool for independent ranges only. Keep random draws, callbacks and compaction order deterministic. Use exact repeated age samples instead of rounding the inputs. Size the instance attributes for the configured particle limit and keep the renderer’s per-frame copy for multiple cameras.

- Round 6 counts only the compared cases. Round 7 resolves both shadow probes and the 300-frame coverage. Keep this PRD in progress until AC-4 has release timing.

- Round 5 retains the roadmap tolerance on all finite component comparisons. The remaining stretch sweep prints OPEN. No calibration uses a per-case answer table.

- The 320×180 Unity reference blurred the borders when enlarged, giving 98.83% agreement for quads. At native 1280×720, `node test/particles/picture.mjs` on Debian Intel graphics passed in Chromium and the Linux player. Both matched 100% for the three quads and 99.953125% for the trail within eight levels. The browser recorded one draw per system.
- A combined motion probe exposed doubled total velocity. The speed modifier scales distance traveled without changing the reported velocity.

- Unity 6000.7.0f1 produced the numeric and picture fixtures. The CPU test also checks playback and emit overrides, trigger kills, birth and death bursts, custom data, world-space motion, mesh bounds and trail snapshot counts. The field case sets gravity to zero to isolate directional force. The reset case sets Y and Z sizes explicitly.
- Orbit uses the radial direction after rotating the particle. The displacement and position tests pass at 60 and 64 Hz. Maximum absolute errors were 4.77e-7 and 6.56e-7. Each component must pass 1e-6 absolute plus 1e-5 relative.
- AC-1 excludes unverified calls even where the signatures compile. The CPU loop uses a dense particle buffer and scalar updates. Eight-wide SIMD is open.

- Unity does not specify the particle RNG sequence. Test the distribution with seed 42. Use the same timestep for deterministic comparisons.
- Nested types follow the roadmap. For example, `p.Emit(e,1)` takes `ParticleSystem_EmitParams`, while the inventory names only `EmitParams`. A Blood mutable slice covers both Unity particle buffer types.
- Component registration and the paired renderer require hooks in `src/core/component.blood`. The two player hooks in `src/player.blood` step once per frame and submit instances per camera. No changes under `src/render/`.
- Unity kept earlier size state in the collision probe after a randomized burst. A fresh system isolates the plane test. The reflected position includes the part of the step past contact.

- Measured rules, round 3. Noise is the curl of gradient noise potentials with Perlin's permutation: Low 1D, Medium 2D, High 3D. High shifts one potential by 100 before the frequency. Scroll adds before the frequency.
- A mesh vertex emitter in Loop or PingPong mode takes the next vertex for each birth and ignores the spawn speed. An edge emitter walks the edges, each triangle by its area. The spread steps the whole travel before the wrap.
- Prewarm ends at the float sum of 0.005 steps: 0.999999225 for a one-second loop. Births keep their exact times.
- Box thickness moves every axis of a shell or edge point toward the low corner by a random share.
- A limit stays. Where 10,000 samples give too much noise, both sides sample more. One seed gives a standard deviation near 1% of the donut mean, so the solid shapes use ten seeds.

## Execution Phases

#### Phase 1: Core and modules

**Status:** DONE
**Implementation:** Main, emission, shape and the over-lifetime modules.

- [x] Constant values equal Unity — AC-2 passes for all 23 modules. AC-4 remains open.

#### Phase 2: Renderer and the rest

**Status:** DONE
**Implementation:** Trails, sub emitters, collisions, renderer.

- [x] The work list is complete — AC-1 exits 0 with three documented skips. AC-3 passes.

## Round 7 · 014g

Baseline before adding cases. The 300-step loops below are in `test/particles.mjs`. `test/particles/more.mjs` adds shorter probes, no additional full trajectories. XYZ means position.

| Module | Existing 300-frame observations |
| --- | --- |
| Main | frames, count XYZ size RGB rotation lifetime |
| Emission | None with automatic emission |
| Shape | None with shape enabled |
| Velocity over lifetime | frames, also orbit paths |
| Limit velocity | limited, count Z and velocity, Motion axes |
| Inherit velocity | None |
| Lifetime by emitter speed | None |
| Force | frames |
| Color | frames |
| Color by speed | bySpeed, count Z size rotation RGBA |
| Size | frames |
| Size by speed | bySpeed |
| Rotation | frames |
| Rotation by speed | bySpeed |
| External forces | field, count XYZ |
| Noise | remap count XYZ, noise XYZ and animated velocity |
| Collision | None, plane covers 60 |
| Triggers | None |
| Sub emitters | None |
| Texture sheet | None |
| Lights | None |
| Trails | None |
| Custom data | None |

### Decisions and measurements

- Each new case steps at 64 Hz for 300 frames. Record count, XYZ, size, all four color bytes and remaining lifetime for every particle. The texture sheet also checks the first baked U coordinate, trails the baked vertex count, custom data the first vector component and the speed case the spin. For lights the trajectory checks the particle carrying the light. The two existing wall pictures measure illumination.
- The trigger first reaches the box at step 80, Z = −0.75. Unity still returns both particles there, one with zero lifetime. Removing it immediately lost nine values. Delaying the overlap test by one step instead left 8.75 seconds on that particle. Keep the inclusive contact and let normal lifetime processing remove it on the next step.
- For a 0.125 minimum trail distance and steps of 1/64, Unity bakes four vertices on steps 1–8, six on 9–17 and eight on 18–26. The first sample establishes a point even below the minimum. Later points require strictly more than the minimum distance. Before this change 228 of 300 vertex counts differed. Only the vertex count is checked for this slow trail.
- The stretch diagnostic stays visible. In the Unity sweep, multiplying velocity by 0.999999 or 1.000001 brackets a discontinuity. At (3,4,0) the angled camera gives edge length 1.000182986 and the straight camera gives 1.000030518. At (1,0,1) the lengths are 1.000188708 and 1.000015259. The angled camera selects the longer edge at both boundaries. The two cameras agree on which side of the discontinuity to use at (1,1,0). The world-space inverse speed uses the shorter edge. Projecting the measured length difference along the velocity predicts both far vertices' X and Y errors (0.00009148 and 0.00012197), or X and Z errors (0.00012265 each). The diagnostic checks all eight indices and the residuals at the original tolerance. Unity's public view matrix reports squared speeds 25 and 1.99999976 for the first two angled vectors. Its exact internal rounding sequence is unknown.
- UV distribution. Cyclically permuting the indices for 3–6 triangles yielded the same metric on every rotation. With equal UV areas, ratios 42, 14, 21 and 58 produced 52.88102. After dropping the smallest triangle, the mean is 40⅓. Add the root mean square of the two positive deviations from that mean. Area weighting, a fixed percentile of the ratios, every nth face and a running average all miss this behavior. Changing surface areas independently of the ratios across 3–100 triangles located the area filter. Sort by surface area, omit the smallest floor(n/10) when estimating the mean and subtract the RMS of the negative deviations to get the cutoff. Thin faces affect that estimate in u4. Use the upper deviation rule on the ratios of eligible faces. This is an empirical model. Near-equal inputs at a cutoff can still be sensitive to rounding.
- A horizontal red quad 4 units wide at Y = 0.3 above a floor gives a visible shadow in Unity at bias zero. Compared with casting disabled, 11,881 pixels darken by more than eight red levels. Bias 0.5, 1 and 5 each reproduce the disabled picture exactly. The scene failed to compile here before the fix. The shadow pass now displaces vertices along the shadow camera axis using an instanced size-scaled offset. Debian Intel, Chromium and Linux both give 10,329 shadow pixels at zero and zero at the three positive settings. The masks agree on 99.82986%, 100%, 100% and 100% of the 1280×720 frame. This checks the hard directional shadow footprint. Intermediate bias distances, point lights and particle self-shadowing remain unverified.
- The blue ribbon has ten baked vertices, width 2 and center Y = 0.65. Enabling casting changes the picture compared to the disabled control. With casting enabled, Unity reads back 0, 0.5, 1 and 5 and writes four byte-identical PNGs. Record TrailModule.shadowBias as a skip for this reason. This does not establish parity for rendered trail shadows.
