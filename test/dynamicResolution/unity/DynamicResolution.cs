// What a Linux player of Unity gives for ScalableBufferManager, the public sizes and the rays from the mouse at the
// scales 1, 0.7 and 0.5. Dynamic resolution needs Vulkan (OpenGL keeps both factors at 1):
//   ORACLE_ARGS=-force-vulkan tools/oracle/player test/dynamicResolution/unity test/golden/dynamicResolution
using System.Collections;
using UnityEngine;
using UnityEngine.AdaptivePerformance;

public static class DynamicResolutionCase {
    static void Sizes(Oracle o, string name, Camera c) {
        o.Write(name + "pixels", c.pixelWidth, c.pixelHeight, c.pixelRect.x, c.pixelRect.y, c.pixelRect.width, c.pixelRect.height, c.aspect);
        o.Write(name + "scaled", c.scaledPixelWidth, c.scaledPixelHeight);
        var ray = c.ScreenPointToRay(new Vector3(123, 77, 0));
        o.Write(name + "ray", ray.origin, ray.direction);
        o.Write(name + "point", c.WorldToScreenPoint(new Vector3(0.4f, -0.3f, 3)));
        o.Write(name + "viewport", c.ScreenToViewportPoint(new Vector3(123, 77, 0)));
        o.Write(name + "world", c.ScreenToWorldPoint(new Vector3(123, 77, 2)));
    }
    static Camera Make(string name, Rect rect, float depth, Color color) {
        var c = new GameObject(name).AddComponent<Camera>();
        c.rect = rect; c.depth = depth; c.clearFlags = CameraClearFlags.SolidColor; c.backgroundColor = color;
        c.allowHDR = false; c.allowMSAA = false; c.nearClipPlane = 0.3f; c.farClipPlane = 100;
        return c;
    }
    static void Scales(Oracle o, string name) { o.Write(name, ScalableBufferManager.widthScaleFactor, ScalableBufferManager.heightScaleFactor); }

    public static IEnumerator Run(Oracle o) {
        o.Write("supports", SystemInfo.supportsDynamicResolution);
        o.Write("screen", Screen.width, Screen.height);
        Scales(o, "start");
        var on = Make("on", new Rect(0, 0, 1, 1), 0, new Color(0.1f, 0.2f, 0.3f));
        o.Write("flagdefault", on.allowDynamicResolution);
        on.allowDynamicResolution = true;
        var off = Make("off", new Rect(0.5f, 0.5f, 0.5f, 0.5f), 1, new Color(0.3f, 0.1f, 0.1f));
        var part = Make("part", new Rect(0.1f, 0.2f, 0.33f, 0.4f), 2, new Color(0.1f, 0.3f, 0.1f));
        part.allowDynamicResolution = true;
        // Two targets: one that follows the scale and one that does not.
        var d = new RenderTextureDescriptor(200, 101, RenderTextureFormat.ARGB32, 24) { useDynamicScale = true };
        var moving = new RenderTexture(d);
        var fixedSize = new RenderTexture(200, 101, 24);
        o.Write("targetflags", moving.useDynamicScale, fixedSize.useDynamicScale);
        var into = Make("into", new Rect(0, 0, 1, 1), 3, Color.gray);
        into.allowDynamicResolution = true; into.targetTexture = moving;
        var still = Make("still", new Rect(0, 0, 1, 1), 4, Color.gray);
        still.allowDynamicResolution = true; still.targetTexture = fixedSize;
        float[] scales = { 1f, 0.7f, 0.5f };
        for (int i = 0; i < scales.Length; i++) {
            string n = "s" + Mathf.RoundToInt(scales[i] * 10);
            ScalableBufferManager.ResizeBuffers(scales[i], scales[i]);
            Scales(o, n + "now");
            for (int f = 0; f < 4; f++) yield return null;
            Scales(o, n + "later");
            o.Write(n + "screen", Screen.width, Screen.height);
            Sizes(o, n + "on", on); Sizes(o, n + "off", off); Sizes(o, n + "part", part); Sizes(o, n + "into", into); Sizes(o, n + "still", still);
            o.Write(n + "texture", moving.width, moving.height, fixedSize.width, fixedSize.height);
        }
        // The limits: each pair, then what the two factors are at once.
        float[,] pairs = { { 0.5f, 0.8f }, { 0.25f, 0.25f }, { 0.1f, 0.1f }, { 0.05f, 0.05f }, { 0.01f, 0.01f }, { 0.001f, 0.9f }, { 0, 0 }, { 0.6f, 0 }, { -1, 0.6f }, { 1.5f, 0.6f }, { 2, 2 }, { 0.33333f, 0.66667f }, { float.NaN, 0.5f }, { float.PositiveInfinity, 0.4f }, { 1, 1 } };
        for (int i = 0; i < pairs.GetLength(0); i++) {
            ScalableBufferManager.ResizeBuffers(pairs[i, 0], pairs[i, 1]);
            Scales(o, "limit" + i);
            yield return null;
            Scales(o, "limitlater" + i);
            o.Write("limitscaled" + i, on.scaledPixelWidth, on.scaledPixelHeight);
        }
        // The steps of the factors: each step itself, and values a little above and below some of them.
        var steps = new System.Collections.Generic.List<float>();
        for (int k = 1; k <= 20; k++) { ScalableBufferManager.ResizeBuffers(k * 0.05f, k / 20f); steps.Add(ScalableBufferManager.widthScaleFactor); steps.Add(ScalableBufferManager.heightScaleFactor); }
        o.Write("steps", steps);
        var near = new System.Collections.Generic.List<float>();
        foreach (int k in new[] { 1, 5, 7, 10, 14, 18 })
            foreach (float step in new[] { 1e-6f, 1e-5f, 1e-4f, 1e-3f, 0.02f, 0.03f }) { ScalableBufferManager.ResizeBuffers(k * 0.05f + step, k * 0.05f - step); near.Add(ScalableBufferManager.widthScaleFactor); near.Add(ScalableBufferManager.heightScaleFactor); }
        o.Write("near", near);
        // The rounding of the scaled size.
        var sizes = new System.Collections.Generic.List<int>();
        for (int i = 1; i <= 40; i++) { ScalableBufferManager.ResizeBuffers(i * 0.025f, 1 - i * 0.02f); yield return null; sizes.Add(on.scaledPixelWidth); sizes.Add(on.scaledPixelHeight); sizes.Add(part.scaledPixelWidth); sizes.Add(part.scaledPixelHeight); }
        o.Write("rounding", sizes);
        // A camera without the flag, then with it, at 0.5.
        ScalableBufferManager.ResizeBuffers(0.5f, 0.5f);
        o.Write("flagoff", off.scaledPixelWidth, off.scaledPixelHeight);
        off.allowDynamicResolution = true;
        o.Write("flagon", off.scaledPixelWidth, off.scaledPixelHeight);
        ScalableBufferManager.ResizeBuffers(1, 1);

        // The automatic form: the values of a new scaler. No provider of this package runs on a desktop.
        o.Write("holder", Holder.Instance == null);
        var a = ScriptableObject.CreateInstance<AdaptiveResolution>();
        Scaler(o, "new", a);
        a.Enabled = true; a.MinBound = 0.3f; a.MaxBound = 0.9f; a.MaxLevel = 5; a.Scale = 0.6f; a.Name = "x"; a.Target = ScalerTarget.CPU; a.VisualImpact = ScalerVisualImpact.High;
        Scaler(o, "set", a);
        for (int f = 0; f < 3; f++) yield return null;
        Scaler(o, "after", a);
        Scales(o, "scalerfactors");
        var s = new AdaptivePerformanceScalerSettings().AdaptiveResolution;
        o.Write("settings", s.name, s.enabled, s.scale, s.visualImpact, s.target, s.maxLevel, s.minBound, s.maxBound);
    }
    static void Scaler(Oracle o, string name, AdaptivePerformanceScaler a) {
        o.Write("scaler" + name, a.Name, a.Enabled, a.Scale, a.VisualImpact, (int)a.Target, a.MaxLevel, a.MinBound, a.MaxBound, a.CurrentLevel, a.OverrideLevel, a.IsMaxLevel, a.NotLeveled, a.GpuImpact, a.CpuImpact);
    }
}
