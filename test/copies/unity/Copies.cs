using System.Collections;
using UnityEngine;

public static class Copies {
    static string C(Color c){return ((int)(c.r*255))+","+((int)(c.g*255))+","+((int)(c.b*255));}
    static string Block(Renderer r,int index=-1){var b=new MaterialPropertyBlock();if(index<0)r.GetPropertyBlock(b);else r.GetPropertyBlock(b,index);return C(b.GetColor("_Color"));}
    public static IEnumerator Run(Oracle o){
        var g=GameObject.CreatePrimitive(PrimitiveType.Cube);
        var r=g.GetComponent<MeshRenderer>();
        var asset=r.sharedMaterial;
        var a=r.material;
        a.color=Color.red;
        var block=new MaterialPropertyBlock();
        block.SetColor("_Color",Color.blue);
        r.SetPropertyBlock(block);
        r.SetPropertyBlock(block,0);
        r.enabled=false;
        var copy=Object.Instantiate(g).GetComponent<MeshRenderer>();
        o.Write("enabled",r.enabled,copy.enabled);
        o.Write("block",r.HasPropertyBlock(),copy.HasPropertyBlock(),Block(copy),Block(copy,0));
        o.Write("shared",a!=asset,copy.sharedMaterial==a,copy.sharedMaterial==asset);
        var b=copy.material;
        o.Write("instance",b==a,copy.sharedMaterial==b,r.sharedMaterial==a);
        b.color=Color.green;
        o.Write("color",C(a.color),C(b.color));
        // The original reads its own instance again.
        o.Write("again",r.material==a,copy.material==b);
        var h=GameObject.CreatePrimitive(PrimitiveType.Sphere);
        var collider=h.GetComponent<Collider>();
        var mine=collider.material;
        var other=Object.Instantiate(h).GetComponent<Collider>();
        o.Write("surface",other.sharedMaterial==mine,other.material==mine,collider.sharedMaterial==mine);
        var camera=new GameObject("camera").AddComponent<Camera>();
        var far=new float[32];far[3]=7f;
        camera.layerCullDistances=far;
        var buffer=new UnityEngine.Rendering.CommandBuffer();
        camera.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.AfterEverything,buffer);
        var second=Object.Instantiate(camera.gameObject).GetComponent<Camera>();
        o.Write("camera",second.layerCullDistances[3],second.commandBufferCount);
        var next=(float[])far.Clone();next[3]=9f;
        second.layerCullDistances=next;
        second.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.AfterEverything,buffer);
        o.Write("cameraAfter",camera.layerCullDistances[3],camera.commandBufferCount);
        var text=new GameObject("text").AddComponent<TextMesh>();
        text.text="original";
        var words=Object.Instantiate(text.gameObject).GetComponent<TextMesh>();
        o.Write("text",words.text);
        words.text="copy";
        o.Write("textAfter",text.text,words.text);
        var source=new GameObject("source").AddComponent<Camera>();
        source.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.AfterEverything,buffer);
        var into=new GameObject("into").AddComponent<Camera>();
        var own=new UnityEngine.Rendering.CommandBuffer();
        into.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.AfterEverything,own);
        into.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.BeforeDepthTexture,own);
        into.CopyFrom(source);
        o.Write("copyFrom",into.commandBufferCount,source.commandBufferCount);
        // Only the MeshRenderer is destroyed: the middle pixel of a camera before and after.
        var eye=new GameObject("eye").AddComponent<Camera>();
        eye.clearFlags=CameraClearFlags.SolidColor;eye.backgroundColor=Color.black;
        eye.transform.position=new Vector3(100,0,-3);
        var target=new RenderTexture(8,8,16);eye.targetTexture=target;
        var box=GameObject.CreatePrimitive(PrimitiveType.Cube);box.transform.position=new Vector3(100,0,0);
        box.GetComponent<MeshRenderer>().material=new Material(Shader.Find("Unlit/Color")){color=Color.white};
        var read=new Texture2D(8,8);
        System.Func<string> middle=()=>{eye.Render();RenderTexture.active=target;read.ReadPixels(new Rect(0,0,8,8),0,0);RenderTexture.active=null;return C(read.GetPixel(4,4));};
        var before=middle();
        Object.DestroyImmediate(box.GetComponent<MeshRenderer>());
        o.Write("rendererDestroyed",before,middle());
        yield return null;
    }
}
