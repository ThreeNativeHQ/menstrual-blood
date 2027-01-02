// What the two stream types write and read (PRD-055): the bytes, the lengths, and the values after the end of the data.
// A 64-bit number is text, because JSON has only doubles.
using System;
using System.Collections;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;

public static class Streams {
    static object[] State(ref DataStreamWriter w) => new object[] { w.Length, w.LengthInBits, w.Capacity, w.HasFailedWrites };
    static object[] State(ref DataStreamReader r) => new object[] { r.GetBytesRead(), r.GetBitsRead(), r.Length, r.HasFailedReads };
    static byte[] Bytes(ref DataStreamWriter w) => w.AsNativeArray().ToArray();
    static NativeArray<byte> Native(params byte[] b) => new NativeArray<byte>(b, Allocator.Temp);

    public static IEnumerator Run(Oracle o) {
        // Each type alone, with its limits.
        var w = new DataStreamWriter(256, Allocator.Temp);
        o.Write("stream empty", State(ref w));
        var done = new List<bool> {
            w.WriteByte(0), w.WriteByte(255), w.WriteShort(-2), w.WriteShort(short.MinValue), w.WriteUShort(65534),
            w.WriteInt(-3), w.WriteInt(int.MinValue), w.WriteUInt(4000000000), w.WriteLong(-4), w.WriteLong(long.MinValue),
            w.WriteULong(ulong.MaxValue - 1), w.WriteFloat(1.5f), w.WriteFloat(-0f), w.WriteFloat(float.PositiveInfinity),
            w.WriteDouble(-2.25), w.WriteBytes(Native(7, 8, 9)), w.WriteBytes(Native()),
            w.WriteShortNetworkByteOrder(-2), w.WriteUShortNetworkByteOrder(258), w.WriteIntNetworkByteOrder(-3), w.WriteUIntNetworkByteOrder(16909060)
        };
        o.Write("stream done", done);
        o.Write("stream bytes", Bytes(ref w));
        o.Write("stream state", State(ref w));

        var r = new DataStreamReader(w.AsNativeArray());
        o.Write("read start", State(ref r));
        o.Write("read small", r.ReadByte(), r.ReadByte(), r.ReadShort(), r.ReadShort(), r.ReadUShort(), r.ReadInt(), r.ReadInt(), r.ReadUInt());
        o.Write("read long", r.ReadLong().ToString(), r.ReadLong().ToString(), r.ReadULong().ToString());
        o.Write("read real", r.ReadFloat(), r.ReadFloat(), r.ReadFloat(), r.ReadDouble());
        var three = Native(0, 0, 0);
        r.ReadBytes(three);
        o.Write("read bytes", three.ToArray());
        o.Write("read network", r.ReadShortNetworkByteOrder(), r.ReadUShortNetworkByteOrder(), r.ReadIntNetworkByteOrder(), r.ReadUIntNetworkByteOrder());
        o.Write("read state", State(ref r));

        // After the end: what comes back, and whether a later smaller read still works.
        var s = new DataStreamReader(Native(1, 2, 3));
        o.Write("end int", s.ReadInt(), State(ref s));
        o.Write("end short", s.ReadShort(), State(ref s));
        o.Write("end long", s.ReadLong().ToString(), s.ReadULong().ToString(), State(ref s));
        o.Write("end float", s.ReadFloat(), s.ReadDouble(), State(ref s));
        o.Write("end byte", s.ReadByte(), State(ref s));
        o.Write("end more", s.ReadByte(), s.ReadUShort(), s.ReadUInt(), State(ref s));
        var two = Native(5, 6);
        s.ReadBytes(two);
        o.Write("end bytes", two.ToArray(), State(ref s));
        var part = new DataStreamReader(Native(1, 2, 3));
        var four = Native(9, 9, 9, 9);
        part.ReadBytes(four);
        o.Write("end part", four.ToArray(), State(ref part), part.ReadByte());

        // SeekSet, also past the end.
        var k = new DataStreamReader(Native(1, 2, 3, 4));
        k.SeekSet(2);
        o.Write("seek", k.ReadByte(), State(ref k));
        k.SeekSet(0);
        o.Write("seek back", k.ReadShort(), State(ref k));
        k.SeekSet(9);
        o.Write("seek far", k.ReadByte(), State(ref k));

        // A full writer: what fits stays, and a write that does not fit changes nothing.
        var f = new DataStreamWriter(5, Allocator.Temp);
        o.Write("full", f.WriteInt(1), f.WriteShort(2), State(ref f));
        o.Write("full then byte", f.WriteByte(3), f.WriteByte(4), State(ref f), Bytes(ref f));
        o.Write("full bytes", f.WriteBytes(Native(1)), f.WriteBytes(Native()), f.WriteLong(1), f.WriteFloat(1), State(ref f));
        f.Clear();
        o.Write("full clear", State(ref f), f.WriteByte(5), Bytes(ref f));

        // A copy of a writer and of a reader.
        var a = new DataStreamWriter(8, Allocator.Temp);
        a.WriteByte(1);
        var b = a;
        b.WriteByte(2);
        o.Write("copy writer", a.Length, b.Length, Bytes(ref a), Bytes(ref b));
        a.WriteByte(3);
        o.Write("copy writer after", a.Length, b.Length, Bytes(ref a), Bytes(ref b));
        var c = new DataStreamReader(Native(1, 2, 3));
        c.ReadByte();
        var d = c;
        d.ReadByte();
        o.Write("copy reader", c.GetBytesRead(), d.GetBytesRead(), c.ReadByte(), d.ReadByte());

        // Values that nobody made.
        DataStreamWriter none = default;
        DataStreamReader nothing = default;
        o.Write("default", none.IsCreated, nothing.IsCreated, a.IsCreated, c.IsCreated);
        // The Editor throws for a reader that nobody made.
        o.Write("default reader", Try(() => { DataStreamReader x = default; return new object[] { x.Length }; }), Try(() => { DataStreamReader x = default; return new object[] { x.ReadByte() }; }), Try(() => { DataStreamReader x = default; return new object[] { x.GetBytesRead() }; }), Try(() => { DataStreamReader x = default; return new object[] { x.HasFailedReads }; }));
        o.Write("default writer", Try(() => { DataStreamWriter x = default; return new object[] { x.WriteByte(1), x.Length, x.Capacity, x.HasFailedWrites }; }));
        o.Write("zero writer", Try(() => { var x = new DataStreamWriter(0, Allocator.Temp); return new object[] { x.IsCreated, x.WriteByte(1), x.Length, x.Capacity, x.HasFailedWrites }; }));
        o.Write("little", DataStreamWriter.IsLittleEndian, DataStreamReader.IsLittleEndian);
        yield break;
    }
    static object[] Try(Func<object[]> f) {
        try { return f(); } catch (Exception e) { return new object[] { e.GetType().Name }; }
    }
}
