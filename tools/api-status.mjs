// Public API inventory of UnityEngine against the Blood source.
//   node tools/api-status.mjs           write docs/api/ and the README block
//   node tools/api-status.mjs --check   exit 1 when an output is stale
//   node tools/api-status.mjs --prd 005 list what is left for one PRD, exit 1 when something is
// api/unity/api.json has the Unity side (tools/inventory/run writes it). A member is done when Blood has it, its parameters
// have the Unity names and order, and api/unity/checked/<lane>.txt names the test that compares it with Unity:
//   test/math.mjs: Vector3.Dot Vector3.normalized    the test compares these members with values that Unity wrote
//   differs Vector3.foo: reason                      allowed signature difference, with the Blood spelling
//   skip Vector3.bar: reason                         leaves the count and stays visible in the chart
// A member is checked only when Blood has every Unity form of the call: each argument list of api.json, with its names,
// types and optional arguments. A line that names one form excuses that form only:
//   differs Vector3.foo(a:Single, b:Int32): reason   the form is written as in api.json
//   skip Vector3.bar(t:Type): reason
// An enum is one cell: Blood must have all its value names.
// Names in Blood: namespace UnityEngine. A nested type A.B is A_B. An overload that default arguments cannot express is
// Member__Type1_Type2, with the Unity types of the parameters that tell it apart. A property x is x() and setX(value).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

process.chdir(resolve(dirname(new URL(import.meta.url).pathname), '..'))
export const PRDS = {
  '003': 'Objects and scenes', '004': 'Scripts and time', '005': 'Math', '006': 'Cameras, materials, drawing', '007': 'Lights and shadows',
  '008': 'Meshes and lines', '009': 'Textures and sprites', '010': 'Physics', '011': 'Animation', '012': 'Input and screen',
  '013': 'Audio', '014': 'Particles', '015': 'Assets and data', '016': 'Canvas and text', '017': 'Navigation', '045': 'Frame times',
  '046': 'Dynamic resolution'
}
// First match wins, on "Module Type". 'later' is after v1, a string that starts with ! is out of scope.
const OWNERS = [
  [/Attribute$|^Core (AddComponentMenu|ContextMenu|DefaultExecutionOrder|DisallowMultipleComponent|Execute\w+|HideInInspector|ImageEffect\w+|RequireComponent|SerializeReference|\w*Exception|Assembly\w+|Inspector\w+|Dictionary\w+|Property(Name|Attribute))$/, '!attributes and exceptions'],
  [/UnityEngineInternal|^Core (iOS|tvOS|Apple|WSA|Windows|Android|Device|Search|Serialization|TestTools|Diagnostics|Analytics|Advertisements|SocialPlatforms|DedicatedServer|Internal|Bindings|Scripting|Categorization|CrashReport|AD\w+|iPhone\w+|Handheld|HmiPlatform|Types|TypeManager\w*|TypeTree\w*|Security|Ping|TrackedReference|StackTraceUtility|UnityEventQueueSystem|EventProvider|FrameDebugger)\b/, '!platforms and internals'],
  [/^Core (D3D12|Vulkan|WebGPU)|^Core \w*(SparseTexture|MipmapLimit|LightTransport|LightProbesQuery|Experimental|LowLevel\.Unsafe|VirtualTexturing)/, '!platforms and internals'],
  [/^(Core (FrameTiming|FrameTimingManager)|AdaptivePerformance AdaptivePerformance\.(FrameTiming|Holder|IAdaptivePerformance|IPerformanceStatus|PerformanceBottleneck|PerformanceMetrics))$/, '045'],
  [/^(Core ScalableBufferManager|AdaptivePerformance AdaptivePerformance\.(AdaptivePerformanceScaler|AdaptiveResolution|ScalerTarget|ScalerVisualImpact))$/, '046'],
  [/^(AndroidJNI|AdaptivePerformance|AMD|NVIDIA|XR|UnityAnalytics\w*|UnityConsent|CrashReporting|PerformanceReporting|Insights|ManagedKernel|Scripting|TextCore\w+|Streaming|Accessibility|Subsystems|VirtualTexturing|IMGUI|Localization|Identifiers|GameCenter)\b/, '!platforms and internals'],
  [/^SpriteMask /, '016'],
  [/^(UIElements|VFX|Video|Terrain|TerrainPhysics|Tilemap|Grid|SpriteShape|SpriteMask|Cloth|Vehicles|Wind|AssetBundle|Director|Physics2D|UnityWebRequest\w*)\b/, 'later'],
  [/ (Articulation\w*|LowLevelPhysics\S*|IntegrationInfo\S*|Contact(Pair\w*)|Modifiable\w*|\w+Command|ColliderHit)$|e__FixedBuffer/, 'later'],
  [/^Animation (Animations|Experimental|Human\w*|Avatar\w*|ArmDof|BodyDof|FingerDof|HeadDof|LegDof|SkeletonBone|AnimatorUtility|Playables|IAnimationClipSource)\b/, 'later'],
  [/^Audio (Audio\.|Experimental|WebCam|AudioRenderer|GamepadSpeaker|AudioSettings\.Mobile)|^ParticleSystem ParticleSystemJobs/, 'later'],
  [/^Core (Playables|Jobs|U2D|Rendering\.(?!(AmbientMode|BlendMode|BlendOp|CompareFunction|CullMode|ColorWriteMask|IndexFormat|ShadowCastingMode|StencilOp|LightProbeUsage|ReflectionProbeUsage|RenderQueue|CameraEvent|GraphicsDeviceType|SubMeshDescriptor|VertexAttribute|VertexAttributeDescriptor|VertexAttributeFormat|LightShadowResolution|OpaqueSortMode|DefaultReflectionMode|ReflectionProbeMode|ReflectionProbeRefreshMode|ReflectionProbeTimeSlicingMode|ReflectionProbeClearFlags|TextureDimension|MeshUpdateFlags|CopyTextureSupport|SortingGroup)$))/, 'later'],
  [/^Core (CustomRenderTexture\w*|Billboard\w*|Caching|Cache|CachedAssetBundle|BuildCompression|Compression\w*|HDR\w*|Color(Gamut\w*|Primaries)|WhitePoint|TransferFunction|LightProbe\w*|LightBaking\w*|Lightmap\w*|LightingSettings\S*|MixedLighting\w*|DynamicGI|TransformHandle\S*|TouchScreenKeyboard\S*|ExposedReference|IExposed\w*|ExposedProperty\w*|LazyLoad\w*|FrameTiming\w*|Profiling\S*|ScalableBuffer\w*|ShaderVariant\w*|Shaders\S*|CullingGroup\S*|Rendering(Layer)\w*|Terrain\w*|Virtual\w*|RigidbodyType2D|\w+2D(?<!Texture2D|Ray2D)|SecondarySprite\w*|FullScreenMovie\w*|SortingLayer|Memory\w*|AsyncInstantiate\S*|InstantiateParameters|\w*RenderPipeline\w*|DrivenRect\w*|DrivenTransform\w*|Awaitable\S*|\w*Awaitable\w*|HashUtilities|GUID|EntityId\S*|LODFade\w*|Mesh(LodRange)|TagHandle|MeshLod\w*|Snapping|SnapAxis)$/, 'later'],
  [/^Core (GameObject|Object|Component|Behaviour|Transform\S*|Space|PrimitiveType|HideFlags|LayerMask|SceneManagement\S*|FindObjectsInactive|SendMessageOptions|StaticBatchingUtility)$/, '003'],
  [/^Core (MonoBehaviour|Coroutine|\w*YieldInstruction|WaitFor\w+|WaitUntil|WaitWhile|WaitTimeoutMode|Time|AsyncOperation|Events\S*|LowLevel\S*|ScriptableObject|Debug|ILog\w+|Logger|LogType|LogOption|StackTraceLogType|Assertions\S*|Pool\S*)$/, '004'],
  [/^Core (Vector\w+|Quaternion|Matrix4x4|Mathf|Color|Color32|ColorUtility|Bounds\w*|BoundingSphere|Rect|RectInt|RectOffset|Ray|Ray2D|Plane|FrustumPlanes|Random\S*|AnimationCurve|Keyframe|WeightedMode|WrapMode|Gradient\w*|Pose|GeometryUtility|LineUtility|RangeInt|Hash128)$/, '005'],
  [/^Core (Light\w*|Shadow\w*|ReflectionProbe\S*|Skybox|FogMode|Rendering\.(AmbientMode|LightShadowResolution|DefaultReflection\w*|ReflectionProbe\w*|LightProbeUsage|ShadowCastingMode)|RenderSettings|Flare|LightsMode)$/, '007'],
  [/^Core (Mesh|Mesh\.\w+|MeshFilter|MeshTopology|CombineInstance|BoneWeight1?|BlendShape\w*|LineRenderer|TrailRenderer|Line\w+|SkinWeights|Rendering\.(IndexFormat|SubMesh\w*|VertexAttribute\w*|MeshUpdateFlags))$/, '008'],
  [/^Core (Texture\w*|Cubemap\w*|RenderTexture\w*|RenderBuffer|RenderTargetSetup|Sprite\w*|FilterMode|AnisotropicFiltering|NPOTSupport|VRTextureUsage|Rendering\.(TextureDimension|CopyTextureSupport))$|^ImageConversion/, '009'],
  [/^Physics /, '010'], [/^Animation |^Core (SkinnedMeshRenderer|SkinQuality)$/, '011'],
  [/^InputLegacy |^Core (Screen\w*|Cursor\w*|Display\w*|FullScreenMode|KeyCode|EventModifiers|Resolution|RefreshRate|SystemInfo|DeviceType|BatteryStatus|OperatingSystemFamily|SleepTimeout|Application\w*|RuntimePlatform|NetworkReachability|SystemLanguage|ThreadPriority|UserAuthorization)$/, '012'],
  [/^Audio |^Core Audio/, '013'], [/^ParticleSystem /, '014'],
  [/^JSONSerialize |^Core (Resource\w*|TextAsset|PlayerPrefs)$/, '015'],
  [/^UICommon /, 'later'],
  [/^(UI|TextRendering) |^Core (RectTransform\S*|Rendering\.SortingGroup)$/, '016'], [/^AI /, '017'],
  [/^Core (Camera\S*|Renderer|RendererExtensions|MeshRenderer|Material\w*|Shader|Graphics|GraphicsBuffer\S*|ComputeBuffer\w*|ComputeShader|GL|TexGenMode|Gizmos|QualitySettings|LODGroup|LOD|RenderParams|RenderingPath|DepthTextureMode|TransparencySortMode|OpaqueSortMode|MotionVectorGenerationMode|ColorSpace|StereoTargetEyeMask|ReceiveGI|Rendering\.\w+)$/, '006'],
  [/./, 'later']
]

// ---------- inventory ----------
function inventory() {
  const groups = new Map()
  for (const t of JSON.parse(readFileSync('api/unity/api.json', 'utf8'))) {
    const name = t.name.replace(/^UnityEngine\./, '')
    let prd = OWNERS.find(([p]) => p.test(t.module + ' ' + name))[1]
    if (t.kind === 'delegate') prd = '!attributes and exceptions'
    const g = groups.get(name) ?? { name, module: t.module, kind: t.kind, base: t.base, prd, members: [], info: {} }
    groups.set(name, g)
    if (t.kind === 'enum') { g.members = ['values']; g.values = Object.keys(t.members); continue }
    // UnityEvent and UnityEvent<T0> are one box.
    for (const [m, info] of Object.entries(t.members)) if (!g.info[m]) { g.members.push(m); g.info[m] = info } else if (info.s) g.info[m].s = [...new Set([...g.info[m].s ?? [], ...info.s])]
  }
  return [...groups.values()].filter(g => g.members.length)
}

// ---------- Blood source ----------
// Splits a parameter list on its outer commas.
function split(list) {
  const out = []
  let depth = 0, from = 0
  for (let i = 0; i <= list.length; i++) {
    const c = list[i]
    if (c === '(' || c === '[' || c === '{' || c === '<') depth++
    else if (c === ')' || c === ']' || c === '}' || (c === '>' && list[i - 1] !== '-')) depth--
    else if (i === list.length || (c === ',' && !depth)) { if (list.slice(from, i).trim()) out.push(list.slice(from, i).trim()); from = i + 1 }
  }
  return out
}
// Enums that Blood declares as i32 constants, such as TextureFormat.RGBA32.
const integerEnums = new Set()
function blood() {
  const has = new Map()
  const files = readdirSync('src', { recursive: true }).filter(f => f.endsWith('.blood') && !f.endsWith('package.blood'))
  // A member that is a keyword is declared as Type.r#name.
  for (const f of files) for (const part of readFileSync('src/' + f, 'utf8').replaceAll('.r#', '.').split(/^(?=namespace )/m)) {
    const space = part.match(/^namespace UnityEngine\.?([\w.]*)/)?.[1] ?? ''
    const at = name => (space ? space + '.' : '') + name
    for (const m of part.matchAll(/^(?:@\w+(?:\([^)]*\))? )*pub fn (?:r#)?([\w.]+)(?:<([^>]*)>)?\(([^\n]*)/gm)) {
      let depth = 0, end = 0
      for (; end < m[3].length && !(depth === 0 && m[3][end] === ')'); end++) depth += '([{'.includes(m[3][end]) ? 1 : ')]}'.includes(m[3][end]) ? -1 : 0
      const params = split(m[3].slice(0, end)).map(p => p.match(/^(?:mut |move )*(?:r#)?(\w+) *: *(.*?)( *=.*)?$/)).filter(Boolean)
      const [, name] = m[1].match(/^(.*?)(?:__\w+)?$/)
      if (!has.has(at(name))) has.set(at(name), { calls: [], typed: [] })
      has.get(at(name))?.calls?.push(params.map(p => p[1]))
      has.get(at(name))?.typed?.push({ generics: split(m[2] ?? '').map(g => g.split(':')[0]), params: params.map(p => ({ name: p[1], type: canon(p[2]), optional: !!p[3], enumOf: p[3]?.match(/= *(\w+)\./)?.[1] })) })
    }
    for (const m of part.matchAll(/^(?:@\w+(?:\([^)]*\))? )*pub const ([\w.]+)/gm)) has.set(at(m[1]), has.get(at(m[1])) ?? null)
    for (const m of part.matchAll(/^pub const (\w+)\.\w+ *: *i32/gm)) integerEnums.add(m[1])
    for (const m of part.matchAll(/^(?:@\w+(?:\([^)]*\))? )*pub (struct|enum) (\w+)(?:<[^>]*>)? \{(.*\}$|[\s\S]*?^\})/gm)) {
      if (m[1] === 'enum') { has.set(at(m[2]), { values: new Set(m[3].match(/\b[A-Za-z_]\w*/g)) }); continue }
      if (!has.has(at(m[2]))) has.set(at(m[2]), null)
      for (const line of m[3].split('\n')) if (!/^\s*(priv|\/\/)/.test(line))
        for (const p of line.matchAll(/(?:^|,|\{)\s*(?:pub )?(?:r#)?(\w+)\s*:/g)) if (!has.has(at(m[2] + '.' + p[1]))) has.set(at(m[2] + '.' + p[1]), { field: true })
    }
  }
  return has
}
// The namespace stays, a nested type gets an underscore: SceneManagement.Scene, ParticleSystem_MainModule.
const SPACES = /^((?:SceneManagement|Events|Rendering|Assertions|Pool|LowLevel|AI|Playables|Audio|Animations|AdaptivePerformance|UIElements)\.)?(.*)$/
const spelled = name => { const [, space = '', rest] = name.match(SPACES); return space + rest.replaceAll('.', '_') }
// Blood reserves these method names. The build step accepts the Unity names in an app.
const RENAMED = { 'this[]': 'get_Item' }
const setter = m => 'set' + m[0].toUpperCase() + m.slice(1)
function present(g, m, has) {
  const type = spelled(g.name), member = type + '.' + (RENAMED[m] ?? m), info = g.info[m]
  if (g.kind === 'enum') { const values = has.get(type)?.values; return g.values.every(v => values?.has(v) || has.has(type + '.' + v)) }
  if (!has.has(member)) {
    // Blood has an event as two functions, such as addClicked and removeClicked.
    if (info.k === 'event') return ['add', 'remove'].every(verb => has.has(`${type}.${verb}${m[0].toUpperCase()}${m.slice(1)}`))
    // An element of UI Toolkit that Blood has takes the members of its base, such as Button.text from TextElement.
    if (g.module === 'UIElements' && has.has(type) && g.base && m !== 'new' && !info.st) return present({ ...g, name: 'UIElements.' + g.base, base: '' }, m, has)
    return m === 'new' && g.kind === 'struct' && has.has(type)
  }
  if (has.get(member)?.field || !info.w || info.k === 'method') return true
  return has.has(type + '.' + (m === 'this[]' ? 'set_Item' : setter(m)))
}
// Null when each Blood overload has the parameter names and the order of one Unity overload, or of its first ones.
function drift(g, m, has) {
  const calls = has.get(spelled(g.name) + '.' + (RENAMED[m] ?? m))?.calls, wanted = g.info[m]?.s
  if (!calls || !wanted) return null
  const lists = wanted.flatMap(s => {
    const list = (s.replace(/^<[^>]*>/, '').match(/[^,<]+(?:<[^>]*>[^,]*)?/g) ?? []).map(p => p.trim().replace(/^(out |ref |\.\.\.)/, '').split(/[?:]/)[0]).filter(Boolean)
    // Blood takes the type code of a generic form as a first argument.
    return s.startsWith('<') ? [list, ['type', ...list], ['t', ...list], ['componentType', ...list]] : [list]
  })
  // An instance method has its object first.
  const bad = calls.find(c => !lists.some(l => [c, c.slice(1)].some(mine => mine.join() === l.join())))
  return bad ? `${g.name}.${m}(${bad.join(', ')}) is ${lists.map(l => `(${l.join(', ')})`).slice(0, 4).join(' or ')} in Unity` : null
}

// ---------- call forms ----------
const PRIMITIVE = { Single: 'f32', Double: 'f64', Int32: 'i32', UInt32: 'u32', Int64: 'i64', UInt64: 'u64', Int16: 'i16', UInt16: 'u16', Byte: 'u8', Boolean: 'bool', String: 'str', Type: 'u64', EntityId: 'u64', LoadableSceneId: 'u64' }
function canon(type) {
  // api.json has names without a namespace. A null delegate is None in Blood.
  const t = type.trim().replace(/^UnityEngine\./, '').replace(/^(SceneManagement|Events|Experimental\.Rendering|Rendering|Assertions|Pool|LowLevel|AdaptivePerformance|UIElements)\./, '').replace(/^Option<(.*)>$/, '$1')
  // Delegates are function types: Func<Boolean> is fn() -> bool, Action<T> is fn(T) -> ().
  const call = t.match(/^(Func|Action|UnityAction)(?:<(.*)>)?$/)
  if (call) { const args = split(call[2] ?? '').map(canon), result = call[1] === 'Func' ? args.pop() : '()'; return `fn(${args})->${result}` }
  const own = t.match(/^fn\((.*)\) *-> *(.*)$/)
  if (own) return `fn(${split(own[1]).map(canon)})->${canon(own[2])}`
  const list = t.match(/^(.*)\[\]$/) ?? t.match(/^(?:List|IList|Span|ReadOnlySpan|NativeArray|IEnumerable|IReadOnlyList|Vec)<(.*)>$/) ?? t.match(/^\[(.*?)(?:;.*)?\]$/)
  // One pool type stands for the interface too.
  return list ? `[${canon(list[1])}]` : PRIMITIVE[t] ?? t.replace(/^IObjectPool</, 'ObjectPool<').replaceAll('.', '_')
}
function sameType(unity, mine, generics) {
  // A type parameter of the class, such as T0 or TCollection.
  if (unity === mine || /^T([A-Z0-9]\w*)?$/.test(unity) || generics.includes(unity) || generics.includes(mine)) return true
  return unity[0] === '[' && mine[0] === '[' && sameType(unity.slice(1, -1), mine.slice(1, -1), generics)
}
// The Unity forms of a call that no Blood function takes. A form with optional arguments needs each shorter call too.
function missingForms(g, m, has) {
  const overloads = has.get(spelled(g.name) + '.' + (RENAMED[m] ?? m))?.typed, info = g.info[m]
  if (!overloads || !info?.s) return []
  // Blood takes the object of an instance method as the first argument. A member can be static and instance, as
  // Vector3.Scale: then only a first argument of the type itself is the object.
  const owner = spelled(g.name).split(/[._]/).at(-1), method = m !== 'new' && !m.startsWith('op_')
  return info.s.filter(form => {
    const [, generics = '', list] = form.match(/^(?:<([^>]*)>)?(.*)$/)
    const wanted = split(list).map(p => {
      const [, name, optional, type] = p.replace(/^(?:out |ref |in |params |\.\.\.)+/, '').match(/^(\w+)(\?)?:(.*)$/)
      return { name, optional: !!optional, type: canon(type) }
    })
    const names = split(generics).map(t => t.split(':')[0])
    const required = wanted.findIndex(p => p.optional), from = required < 0 ? wanted.length : required
    for (let count = from; count <= wanted.length; count++) {
      const covered = overloads.some(o => {
        const all = [...names, ...o.generics]
        const receiver = method && (!info.st || o.params[0]?.type.replace(/<.*/, '').split(/[._]/).at(-1) === owner)
        return (receiver ? [o.params, o.params.slice(1)] : [o.params]).some(mine => {
          // Blood takes the type code of GetComponent<T>() as a first argument of type u64.
          if (names.length && mine[0]?.type === 'u64' && /^(t|type|componentType)$/.test(mine[0].name) && mine[0].name !== wanted[0]?.name) mine = mine.slice(1)
          // An i32 takes an enum of constants. Its default value, when it has one, names the enum.
          // api.json names a nested type without its class: MeshDataArray is Mesh_MeshDataArray.
          const takes = (want, p, type = p.type) => sameType(want, type, all) || type === spelled(g.name) + '_' + want ||
            type === 'i32' && integerEnums.has(want) && (p.enumOf ?? want) === want || want[0] === '[' && type[0] === '[' && takes(want.slice(1, -1), p, type.slice(1, -1))
          return mine.length >= count && mine.every((p, i) => i < count ? p.name === wanted[i].name && takes(wanted[i].type, p) : p.optional)
        })
      })
      if (!covered) return true
    }
    return false
  })
}

function states(groups, has) {
  const checked = new Set(), problems = [], different = new Map(), skipped = new Map(), sources = new Map(), excused = new Map()
  const known = new Map(groups.flatMap(g => g.members.map(m => [g.name + '.' + m, g])))
  for (const g of groups) if (g.kind === 'enum') known.set(g.name, g)
  const dir = 'api/unity/checked/', full = id => known.get(id)?.kind === 'enum' && !id.endsWith('.values') ? id + '.values' : id
  // The text of a test and of the files in its folder. A listed member must occur there.
  const source = test => {
    if (!sources.has(test)) {
      const app = test.replace(/\.mjs$/, '')
      sources.set(test, readFileSync(test, 'utf8') + (existsSync(app) ? readdirSync(app, { recursive: true })
        .filter(f => /\.(blood|mjs|cs)$/.test(f)).map(f => readFileSync(app + '/' + f, 'utf8')).join('\n') : ''))
    }
    return sources.get(test)
  }
  for (const f of readdirSync(dir).filter(f => f.endsWith('.txt')).sort()) for (const line of readFileSync(dir + f, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue
    const form = line.match(/^(differs|skip) ([\w.\[\]]+)\((.*?)\):\s+(\S.*)$/)
    if (form) {
      const [, , id, list, reason] = form, g = known.get(id)
      if (g?.info[id.slice(g.name.length + 1)]?.s?.includes(list)) excused.set(`${id}(${list})`, reason)
      else problems.push(`${f}: Unity has no ${id}(${list})`)
      continue
    }
    const note = line.match(/^(differs|skip) (\S+):\s+(\S.*)$/)
    if (note) { if (known.has(note[2])) (note[1] === 'skip' ? skipped : different).set(full(note[2]), note[3]); else problems.push(`${f}: Unity has no ${note[2]}`); continue }
    const [test, rest] = line.split(/:\s+/)
    if (!existsSync(test) || !rest) { problems.push(`${f}: bad line "${line}"`); continue }
    for (const id of rest.trim().split(/\s+/)) {
      const g = known.get(id), m = full(id).slice((g?.name.length ?? 0) + 1)
      if (!g) { problems.push(`${f}: Unity has no ${id}`); continue }
      if (!present(g, m, has)) { problems.push(`${f}: Blood has no ${id}`); continue }
      const word = m === 'new' || m === 'values' ? g.name.split('.').at(-1) : m === 'this[]' ? '' : m.replace(/^op_/, '')
      if (word && !source(test).includes(word)) problems.push(`${f}: ${test} does not use ${id}`)
      checked.add(full(id))
    }
  }
  for (const id of checked) { const g = known.get(id), change = drift(g, id.slice(g.name.length + 1), has); if (change && !different.has(id)) problems.push(`${change}. Match it, or add "differs ${id}: reason"`) }
  const holes = []
  for (const id of checked) {
    const g = known.get(id), m = id.slice(g.name.length + 1)
    const gaps = missingForms(g, m, has).filter(form => !excused.has(`${id}(${form})`))
    if (gaps.length) holes.push({ id, prd: g.prd, gaps })
  }
  for (const { id } of holes) checked.delete(id)
  if (problems.length) throw Error(problems.join('\n'))
  for (const g of groups) g.cells = g.members.map(m => {
    const id = g.name + '.' + m, info = g.info[m]
    const state = skipped.has(id) ? 'skipped' : checked.has(id) ? 'done' : present(g, m, has) ? 'partial' : 'missing'
    const call = g.kind === 'enum' ? `: ${g.values.length} values` : info.s ? info.s.slice(0, 6).map(s => `(${s})`).join(' | ') + (info.s.length > 6 ? ` | ${info.s.length - 6} more` : '') + (info.r && info.r !== 'Void' ? ` -> ${info.r}` : '') : `: ${info.t}${info.w ? '' : ', read only'}`
    const forms = (info?.s ?? []).flatMap(s => excused.has(`${id}(${s})`) ? [`(${s}): ${excused.get(`${id}(${s})`)}`] : [])
    return { m, id, state, note: skipped.get(id) ?? different.get(id) ?? forms.join(' '), call, st: info?.st }
  })
  return holes
}

// ---------- treemap ----------
// Squarified treemap (Bruls et al.), from ThreeNative scripts/unreal-port-status.ts.
function squarify(items, value, r) {
  const queue = items.map(item => ({ item, v: value(item) })).sort((a, b) => b.v - a.v)
  const out = []
  let { x0, y0 } = r
  const { x1, y1 } = r
  let rest = queue.reduce((a, q) => a + q.v, 0)
  const worst = (row, side, scale) => {
    const vs = row.map(q => q.v * scale)
    const s = vs.reduce((a, v) => a + v, 0)
    return Math.max(side * side * Math.max(...vs) / (s * s), s * s / (side * side * Math.min(...vs)))
  }
  while (queue.length) {
    const w = x1 - x0, h = y1 - y0, scale = rest > 0 ? w * h / rest : 0, side = Math.min(w, h)
    const row = queue.splice(0, 1)
    while (queue[0] && worst([...row, queue[0]], side, scale) <= worst(row, side, scale)) row.push(queue.shift())
    const sum = row.reduce((a, q) => a + q.v, 0)
    const thick = side > 0 && scale > 0 ? sum * scale / side : 0
    let off = 0
    for (const q of row) {
      const len = sum > 0 ? q.v / sum * side : 0
      out.push({ item: q.item, rect: w >= h ? { x0, y0: y0 + off, x1: x0 + thick, y1: y0 + off + len }
        : { x0: x0 + off, y0, x1: x0 + off + len, y1: y0 + thick } })
      off += len
    }
    if (w >= h) x0 += thick
    else y0 += thick
    rest -= sum
  }
  return out
}
const COLOR = { done: '#2ea043', partial: '#d29922', missing: '#6e7681', skipped: '#30363d' }
const xml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const fit = (s, px, size) => { const n = Math.floor(px / (size * 0.58)); return n < 3 ? '' : s.length <= n ? s : s.slice(0, n - 1) + '…' }
const num = v => +v.toFixed(1)
const count = (groups, state) => groups.reduce((a, g) => a + g.cells.filter(c => c.state === state).length, 0)
const live = groups => groups.reduce((a, g) => a + g.cells.length, 0) - count(groups, 'skipped')
const percent = (n, d) => d ? (Math.floor(n / d * 1000) / 10).toFixed(1) : '0.0'

function box(g, r, out) {
  const w = r.x1 - r.x0, h = r.y1 - r.y0
  out.push(`<rect x="${num(r.x0)}" y="${num(r.y0)}" width="${num(w)}" height="${num(h)}" fill="#0d1117"/>`)
  const n = g.cells.length
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * w / h))))
  const rows = Math.ceil(n / cols)
  // One path per state keeps the file small. Cells fill row by row, done first.
  const order = ['done', 'partial', 'missing', 'skipped']
  const paths = {}
  const cells = [...g.cells].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
  cells.forEach((c, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - cols * (rows - 1) : cols
    const cw = (w - 1) / inRow, ch = (h - 1) / rows
    const x = r.x0 + 1 + (i % cols) * cw, y = r.y0 + 1 + row * ch
    paths[c.state] = (paths[c.state] ?? '') + `M${num(x)} ${num(y)}h${num(Math.max(0.6, cw - 0.8))}v${num(Math.max(0.6, ch - 0.8))}h${num(-Math.max(0.6, cw - 0.8))}z`
  })
  const done = g.cells.filter(c => c.state === 'done').length
  out.push(`<g><title>${xml(`${g.name}: ${done} of ${n} checked, ${g.kind}`)}</title>` +
    Object.entries(paths).map(([s, d]) => `<path d="${d}" fill="${COLOR[s]}"/>`).join('') + '</g>')
  const label = h > 12 ? fit(g.name, w - 4, 9.5) : ''
  if (label) out.push(`<text x="${num(r.x0 + 3)}" y="${num(r.y0 + 10)}" class="l">${xml(label)}</text>`)
}
function map(groups, areas, rect, out) {
  const size = g => Math.max(g.cells.length, 2)
  const sum = gs => gs.reduce((a, g) => a + size(g), 0)
  const list = areas.map(([name, test]) => ({ name, groups: groups.filter(test) })).filter(a => a.groups.length)
  for (const { item: a, rect: r } of squarify(list, x => sum(x.groups) + 12, rect)) {
    const head = fit(`${a.name} ${percent(count(a.groups, 'done'), live(a.groups))}%`, r.x1 - r.x0 - 6, 11)
    if (head) out.push(`<text x="${num(r.x0 + 3)}" y="${num(r.y0 + 12)}" class="a">${xml(head)}</text>`)
    for (const { item: g, rect: b } of squarify(a.groups, size, { x0: r.x0 + 2, y0: r.y0 + 16, x1: r.x1 - 2, y1: r.y1 - 2 })) box(g, b, out)
  }
}
function svg(v1, later) {
  const W = 1200, H = 1010, out = []
  const title = (y, name, gs) => out.push(`<text x="8" y="${y}" class="h">${name}: ${percent(count(gs, 'done'), live(gs))}% (${count(gs, 'done')}/${live(gs)})</text>`)
  title(24, 'UnityEngine 6000.7 API in Blood, v1', v1)
  let x = 8
  for (const [s, t] of [['done', 'checked against Unity'], ['partial', 'in Blood, not checked'], ['missing', 'missing'], ['skipped', 'skipped with a reason']]) {
    const text = `${t} ${count(v1, s)}`
    out.push(`<rect x="${x}" y="36" width="11" height="11" fill="${COLOR[s]}"/><text x="${x + 16}" y="46" class="g">${text}</text>`)
    x += 34 + text.length * 6.6
  }
  map(v1, Object.entries(PRDS).map(([id, name]) => [name, g => g.prd === id]), { x0: 6, y0: 56, x1: W - 6, y1: 780 }, out)
  title(806, 'After v1', later)
  map(later, [...new Set(later.map(g => g.module))].map(m => [m, g => g.module === m]), { x0: 6, y0: 814, x1: W - 6, y1: H - 6 }, out)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">
<style>.h{fill:#f0f6fc;font-size:17px}.g{fill:#c9d1d9;font-size:12px}.a{fill:#f0f6fc;font-size:11px;font-weight:600}.l{fill:#fff;font-size:9.5px;paint-order:stroke;stroke:#0d1117;stroke-width:2.5px}</style>
<rect width="${W}" height="${H}" fill="#161b22"/>
${out.join('\n')}
</svg>
`
}

// ---------- documents ----------
const MARK = { done: '[x]', partial: '[~]', missing: '[ ]', skipped: '[-]' }
function workList(id, groups) {
  const own = groups.filter(g => g.prd === id).sort((a, b) => (a.kind === 'enum') - (b.kind === 'enum') || a.name.localeCompare(b.name))
  const lines = [`# PRD-${id} work list · ${PRDS[id]}`, '',
    `Generated by \`node tools/api-status.mjs\`. Do not edit. **${count(own, 'done')} of ${live(own)} members checked against Unity**, ${count(own, 'partial')} in Blood but not checked.`, '',
    '`[x]` checked, `[~]` in Blood but not checked, `[ ]` missing, `[-]` skipped. `?` marks an optional argument. The full overload list is in `api/unity/api.json`.', '']
  for (const g of own.filter(g => g.kind !== 'enum')) lines.push(`## ${g.name}`, '', `${count([g], 'done')}/${live([g])} · ${g.kind}${g.base && !/^(Object|ValueType)$/.test(g.base) ? ` : ${g.base}` : ''} · ${g.module} module`, '',
    ...g.cells.map(c => `- ${MARK[c.state]} ${c.st ? 'static ' : ''}\`${c.m}${c.call}\`${c.note ? ` (${c.note})` : ''}`), '')
  const enums = own.filter(g => g.kind === 'enum')
  if (enums.length) lines.push('## Enums', '', ...enums.map(g => `- ${MARK[g.cells[0].state]} \`${g.name}\`: ${g.values.slice(0, 40).join(', ')}${g.values.length > 40 ? `, and ${g.values.length - 40} more in api.json` : ''}${g.cells[0].note ? ` (${g.cells[0].note})` : ''}`), '')
  return lines.join('\n')
}
function differences(v1) {
  const cells = v1.flatMap(g => g.cells.filter(c => c.note).map(c => ({ ...c, prd: g.prd }))), text = s => s.replace(/\|/g, '\\|')
  const table = list => Object.entries(PRDS).flatMap(([id, name]) => {
    const own = list.filter(c => c.prd === id).sort((a, b) => a.id < b.id ? -1 : 1)
    return own.length ? [`### ${name} (${own.length})`, '', '| Unity | In Blood |', '|---|---|', ...own.map(c => `| \`${text(c.id)}\` | ${text(c.note)} |`), ''] : []
  })
  const skipped = cells.filter(c => c.state === 'skipped'), other = cells.filter(c => c.state !== 'skipped')
  return ['# Differences from the Unity API', '', 'Generated by `node tools/api-status.mjs` from `api/unity/checked/`. Do not edit.', '',
    `${other.length} members have another spelling in Blood, and ${skipped.length} members are left out.`, '',
    '## Another spelling', '', ...table(other), '## Left out', '', ...table(skipped)].join('\n')
}
// Each member that Blood does not have and that no line excuses, one line for each type.
function missing(groups, outside) {
  // Core is large, so each of its namespaces is an area. BoundsInt.PositionEnumerator is a nested type and stays in Core.
  const types = new Set(groups.map(g => g.name)), space = g => g.name.includes('.') && !types.has(g.name.split('.')[0]) ? ' · ' + g.name.split('.')[0] : ''
  const area = g => g.module + (g.module === 'Core' ? space(g) : '')
  const areas = [...new Set(groups.map(area))].map(name => ({ name, own: groups.filter(g => area(g) === name) }))
    .map(a => ({ ...a, left: count(a.own, 'missing'), have: count(a.own, 'partial') + count(a.own, 'done') }))
    .filter(a => a.left).sort((a, b) => b.left - a.left || (a.name < b.name ? -1 : 1))
  const lines = ['# Missing from the Unity API', '', 'Generated by `node tools/api-status.mjs`. Do not edit.', '',
    `Blood does not have ${count(groups, 'missing')} members that are in scope. ${count(groups.filter(g => g.prd !== 'later'), 'missing')} of them belong to v1, and the others come after v1. An enum is one member. The parameters are in \`api/unity/api.json\`.`, '',
    'This list does not have:', '',
    '- The members that v1 leaves out or spells in another way. They are in [differences.md](differences.md) with a reason.',
    `- ${outside} members out of scope: XR, Android and console platforms, IMGUI, vendor plugins and Unity internals. The rules are in \`tools/api-status.mjs\`.`,
    '- Unity packages, such as Input System, TextMeshPro, uGUI (`UnityEngine.UI`) and Cinemachine. `api/unity/api.json` has only the engine modules.', '',
    '| Area | Missing | In Blood |', '|---|---:|---:|', ...areas.map(a => `| ${a.name} | ${a.left} | ${a.have} |`), '']
  for (const a of areas) {
    const open = a.own.filter(g => count([g], 'missing')).sort((x, y) => x.name < y.name ? -1 : 1), enums = open.filter(g => g.kind === 'enum')
    lines.push(`## ${a.name}`, '', ...open.filter(g => g.kind !== 'enum').map(g => {
      const have = live([g]) - count([g], 'missing')
      return `- \`${g.name}\`${have ? ` (${have} of ${live([g])} in Blood)` : ''}: ${g.cells.filter(c => c.state === 'missing').map(c => c.m).join(', ')}`
    }), ...enums.length ? [`- Enums: ${enums.map(g => `\`${g.name}\``).join(', ')}`] : [], '')
  }
  return lines.join('\n')
}
const readme = v1 => `<!-- api-status:start (generated by \`node tools/api-status.mjs\`, do not edit) -->
**${percent(count(v1, 'done'), live(v1))}% of the v1 API is checked against Unity** (${count(v1, 'done')} of ${live(v1)} members). ${count(v1, 'partial')} more exist in Blood without a check.

[![Status of the UnityEngine API in Blood](docs/api/status.svg)](docs/releases/v1.0.0.md)

One box is one type, one cell is one public member, and an enum is one cell. Green cells have a test that compares them with Unity 6000.7. The [roadmap](docs/releases/v1.0.0.md) gives the order, [v0.2.0](docs/releases/v0.2.0.md) is the next version, and [docs/api](docs/api/) lists the work for each PRD. [Differences](docs/api/differences.md) lists each exception with its reason, and [Missing](docs/api/missing.md) lists what Blood does not have yet.
<!-- api-status:end -->`

// ---------- run ----------
const args = process.argv.slice(2)
const groups = inventory(), inScope = groups.filter(g => !g.prd.startsWith('!'))
const holes = states(inScope, blood())
const v1 = inScope.filter(g => g.prd !== 'later'), later = inScope.filter(g => g.prd === 'later'), out = groups.filter(g => g.prd.startsWith('!'))
if (args[0] === '--prd') {
  const left = v1.filter(g => g.prd === args[1]).flatMap(g => g.cells).filter(c => c.state === 'missing' || c.state === 'partial')
  if (!PRDS[args[1]]) throw Error('No PRD ' + args[1])
  for (const h of holes.filter(h => h.prd === args[1])) for (const form of h.gaps) console.log(`missing form ${h.id}(${form})`)
  console.log(left.length ? `${left.length} left in PRD-${args[1]}: ${left.map(c => c.id).join(' ')}` : `PRD-${args[1]} is complete`)
  process.exit(left.length ? 1 : 0)
}
const outputs = new Map([['docs/api/status.svg', svg(v1, later)]])
for (const id of Object.keys(PRDS)) if (v1.some(g => g.prd === id)) outputs.set(`docs/api/PRD-${id}.md`, workList(id, v1))
const page = readFileSync('README.md', 'utf8'), block = /<!-- api-status:start[\s\S]*?<!-- api-status:end -->/
if (!block.test(page)) throw Error('README.md has no api-status block')
outputs.set('docs/api/differences.md', differences(v1))
outputs.set('docs/api/missing.md', missing(inScope, out.reduce((a, g) => a + g.members.length, 0)))
outputs.set('README.md', page.replace(block, () => readme(v1)))
const stale = [...outputs].filter(([p, text]) => !existsSync(p) || readFileSync(p, 'utf8') !== text).map(([p]) => p)
if (!args.includes('--check')) {
  mkdirSync('docs/api', { recursive: true })
  for (const f of readdirSync('docs/api')) if (/^PRD-.*\.md$/.test(f) && !outputs.has('docs/api/' + f)) rmSync('docs/api/' + f)
  for (const p of stale) writeFileSync(p, outputs.get(p))
}
console.log(`v1 ${count(v1, 'done')}/${live(v1)} checked, ${count(v1, 'partial')} unchecked in Blood; after v1 ${live(later)}; out of scope ${out.reduce((a, g) => a + g.members.length, 0)}`)
for (const [id, name] of Object.entries(PRDS)) { const g = v1.filter(g => g.prd === id); console.log(id, name.padEnd(28), `${count(g, 'done')}/${live(g)}`, `${g.length} types`) }
if (args.includes('--list')) for (const g of later.concat(out).filter(g => ['Core'].includes(g.module))) console.log(g.prd, g.name, g.members.length)
// These PRDs have closed their forms: a new hole is an error. A lane that closes its forms adds its PRD.
const open = holes.filter(h => ['003', '004', '005'].includes(h.prd))
if (args.includes('--check') && open.length) console.error(open.flatMap(h => h.gaps.map(form => `missing form ${h.id}(${form})`)).join('\n'))
if (args.includes('--check') && stale.length) console.error('Stale: ' + stale.join(', ') + '. Run node tools/api-status.mjs')
if (args.includes('--check') && (open.length || stale.length)) process.exit(1)
