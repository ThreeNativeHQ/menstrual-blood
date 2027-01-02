// Keep the component numbers independent of which subset of the API is built.
import { readFileSync } from 'node:fs'
const api = JSON.parse(readFileSync(new URL('../../api/unity/api.json', import.meta.url)))
const parents = new Map(api.filter(t => /^UnityEngine\.\w+$/.test(t.name) && t.kind === 'class')
  .map(t => [t.name.slice(12), t.base]))
// api.json has no AudioResource, the base of AudioClip.
parents.set('AudioResource', 'Object')
function derives(type, base) {
  const seen = new Set()
  while (type && !seen.has(type)) {
    if (type === base) return true
    seen.add(type)
    type = parents.get(type)
  }
  return false
}
let next = 16
for (const type of [...parents.keys()].sort()) {
  if (type === 'Object' || !derives(type, 'Object')) continue
  const id = type === 'Transform' ? 1 : derives(type, 'Component') ? next++ : 0
  // One string: with FORCE_COLOR, console.log puts color codes around a number.
  console.log(`UnityEngine.${type} UnityEngine.${parents.get(type)} ${id}`)
}
// Append AI components so the existing built-in column numbers stay stable.
for (const type of ['NavMeshAgent', 'NavMeshObstacle'])
  console.log(`UnityEngine.AI.${type} UnityEngine.Behaviour ${next++}`)
// PRD-016: the sorting group of a canvas or of sprites.
console.log(`UnityEngine.Rendering.SortingGroup UnityEngine.Behaviour ${next++}`)
// PRD-046: the members of a scaler are on its base class.
console.log('UnityEngine.AdaptivePerformance.AdaptiveResolution UnityEngine.AdaptivePerformance.AdaptivePerformanceScaler 0')
// PRD-037: UI Toolkit. An element is not a component. Unity has more classes between these.
console.log(`UnityEngine.UIElements.UIDocument UnityEngine.MonoBehaviour ${next++}`)
console.log('UnityEngine.UIElements.VisualTreeAsset UnityEngine.ScriptableObject 0')
console.log('UnityEngine.UIElements.PanelSettings UnityEngine.ScriptableObject 0')
for (const [type, base] of Object.entries({ TextElement: 'VisualElement', Label: 'TextElement', Button: 'TextElement', Toggle: 'VisualElement',
  Slider: 'VisualElement', ScrollView: 'VisualElement', Image: 'VisualElement', ProgressBar: 'VisualElement', SliderInt: 'VisualElement' }))
  console.log(`UnityEngine.UIElements.${type} UnityEngine.UIElements.${base} 0`)
// PRD-038: the events.
for (const [base, types] of Object.entries({ EventBase: 'PointerEventBase FocusEventBase KeyboardEventBase PointerCaptureEvent PointerCaptureOutEvent MouseEnterEvent MouseLeaveEvent WheelEvent NavigationMoveEvent NavigationSubmitEvent NavigationCancelEvent',
  PointerEventBase: 'PointerDownEvent PointerUpEvent PointerMoveEvent PointerCancelEvent ClickEvent PointerEnterEvent PointerLeaveEvent',
  FocusEventBase: 'FocusInEvent FocusOutEvent FocusEvent BlurEvent', KeyboardEventBase: 'KeyDownEvent KeyUpEvent' }))
  for (const type of types.split(' ')) console.log(`UnityEngine.UIElements.${type} UnityEngine.UIElements.${base} 0`)
