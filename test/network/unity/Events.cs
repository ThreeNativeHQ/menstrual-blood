// The order of the events of a client, the states and the error numbers of NetworkDriver (PRD-055). A server of the same
// package answers over the loopback address. Only the client writes values: a game is a client in the engine.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using Unity.Collections;
using Unity.Networking.Transport;
using Unity.Networking.Transport.Error;
using UnityEngine;

public static class Events {
    static NetworkDriver server, client;
    static NetworkPipeline serverReliable, serverPlain, reliable, plain;
    static NetworkConnection peer;
    static void Tick() {
        client.ScheduleUpdate().Complete();
        server.ScheduleUpdate().Complete();
    }
    // The next event of the client, as text.
    static string Next(out NetworkConnection from) {
        var type = client.PopEvent(out from, out var reader, out var pipe);
        var text = type.ToString();
        if (type == NetworkEvent.Type.Data) text += " " + (pipe == reliable ? "reliable" : pipe == plain ? "plain" : pipe == NetworkPipeline.Null ? "null" : "?") + " " + reader.ReadInt() + " of " + reader.Length;
        else text += " " + (reader.IsCreated ? reader.Length : 0) + (type == NetworkEvent.Type.Disconnect ? " " + (DisconnectReason)reader.ReadByte() : "");
        return text;
    }
    // All events until the client has `count` of them, and then one pop more.
    static IEnumerator Collect(List<string> log, int count) {
        for (var i = 0; i < 600 && log.Count < count; i++) {
            Tick();
            if (!peer.IsCreated) peer = server.Accept();
            string text;
            while ((text = Next(out _)) != "Empty 0") log.Add(text);
            System.Threading.Thread.Sleep(2);
            if (i % 50 == 49) yield return null;
        }
        log.Add(Next(out _));
    }
    static int Say(NetworkDriver driver, NetworkPipeline pipe, NetworkConnection to, int value, int extra = 0) {
        var code = driver.BeginSend(pipe, to, out var writer);
        if (code != 0) return code;
        writer.WriteInt(value);
        for (var i = 0; i < extra; i++) writer.WriteByte(0);
        return driver.EndSend(writer);
    }
    public static IEnumerator Run(Oracle o) {
        o.Write("types", Enum.GetValues(typeof(NetworkEvent.Type)).Cast<object>().Select(v => v + "=" + Convert.ToInt32(v)).ToArray());
        o.Write("states", Enum.GetValues(typeof(NetworkConnection.State)).Cast<object>().Select(v => v + "=" + Convert.ToInt32(v)).ToArray());
        o.Write("reasons", Enum.GetValues(typeof(DisconnectReason)).Cast<object>().Select(v => v + "=" + Convert.ToInt32(v)).ToArray());
        o.Write("codes", Enum.GetValues(typeof(StatusCode)).Cast<object>().Select(v => v + "=" + Convert.ToInt32(v)).ToArray());

        server = NetworkDriver.Create();
        serverReliable = server.CreatePipeline(typeof(ReliableSequencedPipelineStage));
        serverPlain = server.CreatePipeline(typeof(NullPipelineStage));
        server.Bind(NetworkEndpoint.LoopbackIpv4);
        server.Listen();
        var settings = new NetworkSettings();
        settings.WithNetworkConfigParameters(connectTimeoutMS: 50, maxConnectAttempts: 4);
        client = NetworkDriver.Create(settings);
        reliable = client.CreatePipeline(typeof(ReliableSequencedPipelineStage));
        plain = client.CreatePipeline(typeof(NullPipelineStage));
        o.Write("driver", client.IsCreated, default(NetworkDriver).IsCreated, default(NetworkPipeline) == NetworkPipeline.Null, reliable == plain, reliable == NetworkPipeline.Null);

        // Without a connection.
        var none = default(NetworkConnection);
        o.Write("none", none.IsCreated, client.GetConnectionState(none).ToString(), client.Disconnect(none), client.BeginSend(none, out var unused), unused.IsCreated, client.PopEventForConnection(none, out _).ToString());
        o.Write("empty", Next(out var nobody), nobody.IsCreated, nobody == none);

        // Connect, and a send before the answer.
        var link = client.Connect(server.GetLocalEndpoint());
        o.Write("connecting", link.IsCreated, link == none, client.GetConnectionState(link).ToString(), link.GetState(client).ToString(), Say(client, NetworkPipeline.Null, link, 1), client.GetMaxSupportedPayloadSize(link, NetworkPipeline.Null) > 0);
        var log = new List<string>();
        yield return Collect(log, 1);
        o.Write("connect", log);
        o.Write("connected", client.GetConnectionState(link).ToString(), client.GetMaxSupportedPayloadSize(link, NetworkPipeline.Null) > 1000, client.GetEventQueueSizeForConnection(link));

        // What a send returns. EndSend gives a count with the headers of the package, so only its sign counts.
        o.Write("send", Say(client, NetworkPipeline.Null, link, 1) > 0, Say(client, reliable, link, 2) > 0, Say(client, plain, link, 3) > 0);
        o.Write("send size", client.BeginSend(link, out var big, 100000), big.IsCreated, client.BeginSend(link, out var small, 10), small.IsCreated, small.Capacity);
        o.Write("send small", small.WriteLong(1), small.WriteShort(1), small.WriteByte(1), small.HasFailedWrites);
        var failed = client.EndSend(small);
        o.Write("send failed", failed);
        client.BeginSend(link, out var dropped);
        dropped.WriteInt(99);
        client.AbortSend(dropped);
        try { o.Write("send none", client.EndSend(default)); } catch (Exception e) { o.Write("send none", e.GetType().Name); }

        // The server sends in one update: an event for each message, in the order of each pipeline.
        for (var i = 0; i < 50 && server.GetEventQueueSizeForConnection(peer) < 3; i++) { Tick(); System.Threading.Thread.Sleep(2); }
        var got = new List<string>();
        for (NetworkEvent.Type type; (type = server.PopEvent(out _, out var reader, out var pipe)) != NetworkEvent.Type.Empty;)
            got.Add(type + " " + (pipe == serverReliable ? "reliable" : pipe == serverPlain ? "plain" : "null") + " " + reader.ReadInt());
        o.Write("server got", got);
        for (var i = 0; i < 3; i++) Say(server, serverReliable, peer, 10 + i);
        for (var i = 0; i < 3; i++) Say(server, serverPlain, peer, 20 + i, i);
        for (var i = 0; i < 3; i++) Say(server, NetworkPipeline.Null, peer, 30 + i);
        log = new List<string>();
        yield return Collect(log, 9);
        foreach (var name in new[] { "reliable", "plain", "null" }) o.Write("data " + name, log.Where(l => l.Contains(" " + name + " ")).ToList());
        o.Write("data end", log.Last(), log.Count);

        // An update throws away the events that the game did not pop.
        void Server() { server.ScheduleUpdate().Complete(); System.Threading.Thread.Sleep(5); }
        for (var i = 0; i < 2; i++) Say(server, NetworkPipeline.Null, peer, 40 + i);
        Server();
        client.ScheduleUpdate().Complete();
        var waiting = client.GetEventQueueSizeForConnection(link);
        client.ScheduleUpdate().Complete();
        o.Write("queue", waiting, client.GetEventQueueSizeForConnection(link));

        // Messages and then the end of the server, in one update: the messages come first, and then one Disconnect.
        for (var i = 0; i < 2; i++) Say(server, NetworkPipeline.Null, peer, 50 + i);
        Server();
        server.Disconnect(peer);
        Server();
        client.ScheduleUpdate().Complete();
        o.Write("remote close", client.GetConnectionState(link).ToString(), client.GetEventQueueSizeForConnection(link));
        log = new List<string>();
        for (var i = 0; i < 4; i++) log.Add(Next(out var from) + (from == link ? " link " : " none ") + client.GetConnectionState(link));
        o.Write("remote close events", log);
        o.Write("remote close after", client.GetConnectionState(link).ToString(), Say(client, NetworkPipeline.Null, link, 5), client.Disconnect(link), client.PopEventForConnection(link, out _).ToString(), client.GetMaxSupportedPayloadSize(link, NetworkPipeline.Null));

        // A close by the game itself gives no event.
        peer = default;
        var second = client.Connect(server.GetLocalEndpoint());
        log = new List<string>();
        yield return Collect(log, 1);
        o.Write("second", log, second == link, client.GetConnectionState(link).ToString(), client.GetConnectionState(second).ToString());
        o.Write("own close", client.Disconnect(second), client.GetConnectionState(second).ToString(), Say(client, NetworkPipeline.Null, second, 6), client.Disconnect(second));
        log = new List<string>();
        for (var i = 0; i < 10; i++) {
            Tick();
            log.Add(Next(out _));
            System.Threading.Thread.Sleep(2);
        }
        o.Write("own close events", log.Distinct().ToList(), client.GetConnectionState(second).ToString());

        // Nobody listens: one Disconnect with a reason.
        var lost = client.Connect(NetworkEndpoint.LoopbackIpv4.WithPort(9));
        log = new List<string>();
        yield return Collect(log, 1);
        o.Write("lost", log, client.GetConnectionState(lost).ToString());

        client.Dispose();
        server.Dispose();
        o.Write("disposed", client.IsCreated);
    }
}
