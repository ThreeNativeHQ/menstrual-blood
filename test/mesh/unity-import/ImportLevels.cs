using System.Collections;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEngine;

// PRD-042: does the model importer of Unity make levels by default? The case writes a model of 20,000 triangles,
// imports it with the settings of a new file and reads the mesh.
public static class ImportLevels {
    public static IEnumerator Run(Oracle o) {
        const int size = 100;
        const string path = "Assets/Cases/bumpy.obj";
        var text = new StringBuilder();
        for (var y = 0; y <= size; y++) for (var x = 0; x <= size; x++)
            text.AppendFormat(CultureInfo.InvariantCulture, "v {0} {1} {2}\n", x * 0.1f, Mathf.Sin(x * 0.3f) * Mathf.Sin(y * 0.3f), y * 0.1f);
        for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
            var at = y * (size + 1) + x + 1;
            text.AppendFormat("f {0} {1} {2}\nf {1} {3} {2}\n", at, at + size + 1, at + 1, at + size + 2);
        }
        File.WriteAllText(path, text.ToString());
#if UNITY_EDITOR
        UnityEditor.AssetDatabase.ImportAsset(path);
        var importer = UnityEditor.AssetImporter.GetAtPath(path);
        var setting = importer.GetType().GetProperty("generateMeshLods");
        o.Write("generateMeshLods", setting == null ? "no such property" : setting.GetValue(importer).ToString());
        var mesh = UnityEditor.AssetDatabase.LoadAssetAtPath<Mesh>(path);
        o.Write("lodCount", mesh.lodCount);
        o.Write("triangles", (int)mesh.GetIndexCount(0) / 3);
#endif
        yield return null;
    }
}
