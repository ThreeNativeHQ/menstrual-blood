# ThreeBlood in a game

A game can call every part of ThreeBlood (`three.*`, `tsl.*`) at any time, in any file, with no setup. Use it when the Unity API does not have what you need. Use the Unity API for all other things: it keeps objects, physics and scripts correct.

Every example below compiles: [examples/bridge/main.blood](../examples/bridge/main.blood).

## Names

A bare name is Unity. A name with `three.` or `tsl.` is ThreeBlood.

| Unity | ThreeBlood |
|---|---|
| `Mesh` | `three.Mesh.new(geometry, material)` makes a `three.Object3D` |
| `Material` | `three.Material` |
| `Color` (sRGB) | `three.Color` (linear). `setHex` converts from sRGB, and `color.linear` gives the values |
| `Texture` | `three.Texture` |
| `Vector3` | `three.Vector3` (`f64`) |

## The Z axis flips

Unity is left-handed, ThreeBlood is right-handed.

| Value | Unity | ThreeBlood |
|---|---|---|
| Position, direction | `(x, y, z)` | `(x, y, -z)` |
| Euler angles | `(x, y, z)` | `(-x, -y, z)`, in radians |
| Quaternion | `(x, y, z, w)` | `(-x, -y, z, w)` |

The same rule holds inside `object3D()`: a child at Unity local `(1, 2, 3)` is at `(1, 2, -3)`. Unity forward is `-z` there.

## The bridge

| Call | Gives |
|---|---|
| `ThreeBlood.scene()` | The scene that all cameras draw |
| `ThreeBlood.renderer()` | A handle: `ThreeBlood.renderer().edit { r => r.toneMapping = three.AgXToneMapping }` |
| `gameObject.object3D()` | A node that follows the Transform and hides with the GameObject |
| `renderer.object3D()` | The object that draws this Renderer. Give it a material first |
| `camera.object3D()` | The camera that draws for this Camera |
| `light.object3D()` | The light of ThreeBlood |
| `mesh.geometry()` | The `three.BufferGeometry` |
| `material.node()` | The `three.Material` |
| `texture.texture()` | The `three.Texture`: 2D, cube or render texture |
| `Mesh.fromGeometry(geometry)` | A Unity `Mesh` |
| `Material.fromNode(material)` | A Unity `Material` |
| `Texture.fromTexture(texture)` | A Unity `Texture` |
| `ThreeBlood.onBeforeRender(f)`, `onAfterRender(f)` | `f(camera: Camera)` runs before and after each camera draws |
| `ThreeBlood.skipScene()` | In `onBeforeRender`: you draw the scene for this camera |

## Who owns an object

- The engine owns the scene, the renderer and each object that the bridge gives. Do not `dispose()` them.
- The engine writes the place and the visibility of those objects. Move the Unity object, not the ThreeBlood one.
- You own what you make. `Destroy(gameObject)` takes its `object3D()` and your children of it off the screen. It does not dispose your children: in `OnDestroy`, call `removeFromParent()` and then `dispose()` on a child that you do not use again.
- A handle from a destroyed object draws nothing.
- A node that you find by a search of the scene belongs to the engine. `Destroy` ends it, so do not keep its handle. Your own children of it stay yours.
- An object that you take with `renderer.object3D()` has no automatic levels of detail: it draws the whole mesh. The levels of `SetLods` stay, so its geometry can be a level.
- Each level of a mesh has one reduced geometry, and it stays with the mesh. An edit of the mesh writes into it. As with `mesh.geometry()`, read its attributes again after an edit, because it can get new ones.
- A mesh that has no object keeps its reduced geometries on the CPU, as it keeps its full data: for a ball of 561 vertices with three `SetLods` levels, 21,208 bytes of levels beside 85,336 bytes of the mesh.
- `mesh.geometry()` of a loaded model ends its automatic levels for all objects with that mesh, because a game can change it. Edit vertices only through this handle: an edit through a node (`renderer.object3D()`, `ThreeBlood.scene()`) or on a mesh with `SetLods` does not reach the reduced geometries.
- `Instantiate` does not copy your children of `object3D()`.

## Limits

- **TSL on the Standard shader does not show.** The engine writes the fragment node of Standard and Legacy materials. Use `Material.fromNode`.
- **One node for `Material.fromNode`.** `renderer.material` and `new Material(source)` draw with the same node. A property block does nothing.
- **`Texture.fromTexture` has no Unity pixels.** It is not readable, and `Graphics.CopyTexture` cannot use it.
- **3D textures and texture arrays have no `texture()` yet.**
- **`Mesh.fromGeometry` has no Unity data.** `vertexCount` is 0 and a `MeshCollider` is empty. The geometry is in ThreeBlood space.
- **A change of a Unity mesh writes `mesh.geometry()` again.** Your edits of that channel are lost.
- **A Renderer keeps its object when its mesh changes.** Your children and the handle stay on it.
- **Unity lights light ThreeBlood materials only when they cast shadows.** Add a ThreeBlood light, or use a material that needs none.
- **Do not add children to a light node.** A Directional light node is not at the place of its Transform.
- **`renderer.enabled` and `layer` do not change `gameObject.object3D()`.**
- **`OnRenderObject` does not run.** Use `ThreeBlood.onAfterRender`.

## Callbacks

`onBeforeRender` and `onAfterRender` hold one function each. A second call replaces the first. A stored function cannot capture variables: use a named function, and keep state in the statics of a script (`pub struct FxStatics`, read as `Fx.name`). Do not call `ThreeBlood.renderer().edit` inside another one, or inside a ThreeBlood `onBeforeRender`: use the renderer argument there.

## Five recipes

### 1. A ThreeBlood object on a GameObject

```
pub struct Carried { component: Component }
fn Carried.Start(mut this: Carried) {
    let ring = three.Mesh.new(three.TorusGeometry.new(0.8, 0.25, 16, 48), .Some(three.MeshNormalMaterial.new()))
    let _ = gameObject.object3D().add(ring)
}
fn Carried.Update(mut this: Carried) { transform.Rotate(Vector3.up * 9) }
```

### 2. A TSL material on a Unity Renderer

```
let material = three.MeshBasicNodeMaterial.new()
let bands = tsl.positionLocal.y.mul(30).sin().mul(0.5).add(0.5)
material.setColorNode(.Some(tsl.mix(tsl.vec3(0.05, 0.1, 0.6), tsl.vec3(0.9, 0.5, 0.1), bands)))
let sphere = GameObject.CreatePrimitive(PrimitiveType.Sphere)
sphere.GetComponent<MeshRenderer>().sharedMaterial = Material.fromNode(material)
```

To change a value each frame, keep a `tsl.uniform(value)` in a static and call `setValue` in `Update`.

### 3. A ThreeBlood geometry, lit by Unity

```
let knot = GameObject.new("Knot")
knot.AddComponent<MeshFilter>().sharedMesh = Mesh.fromGeometry(three.TorusKnotGeometry.new(0.55, 0.18, 96, 12))
let material = Material.new(Shader.Find("Standard"))
knot.AddComponent<MeshRenderer>().sharedMaterial = material
```

### 4. Many copies in one draw

```
let cube = GameObject.CreatePrimitive(PrimitiveType.Cube)
let shape = cube.GetComponent<MeshFilter>().sharedMesh.geometry()
Object.DestroyImmediate(cube)
let paint = Material.new(Shader.Find("Unlit/Color"))
let many = three.InstancedMesh.new(shape, paint.node(), 400)
let place = three.Matrix4.new()
for i: u32 in 0..400 {
    let x = (i % 20).to_f64() * 0.5 - 4.75
    let z = (i / 20).to_f64() * 0.5 - 4.0
    let _ = place.makeScale(0.3, 0.1, 0.3).setPosition(x, -0.5, -z)
    let _ = many.setMatrixAt(i, place)
}
let _ = ThreeBlood.scene().add(many)
```

### 5. Bloom and tone mapping after the scene

```
pub struct Glow { component: Component }
pub struct GlowStatics { chain: Option<three.RenderPipeline> = .None }

// In RuntimeInitializeOnLoadMethod or Start:
ThreeBlood.onBeforeRender(skip)
ThreeBlood.onAfterRender(compose)

// The pipeline draws the scene itself.
fn skip(camera: Camera) { ThreeBlood.skipScene() }
fn compose(camera: Camera) {
    if Glow.chain is .None {
        let view = tsl.pass(ThreeBlood.scene(), camera.object3D())
        let color = view.getTextureNode()
        Glow.chain = .Some(ThreeBlood.renderer().edit { r =>
            r.toneMapping = three.ACESFilmicToneMapping
            three.RenderPipeline.new(r, color.add(tsl.bloom(color, 0.5, 0.4, 0.9)))
        })
    }
    if Glow.chain is .Some(chain) { ThreeBlood.renderer().edit { r => chain.render(mut r) } }
}
```

The chain is for one camera that fills the screen.
