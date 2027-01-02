// NetworkEndpoint: the texts that it reads and gives (PRD-055).
using System;
using System.Collections;
using Unity.Networking.Transport;
using UnityEngine;

public static class Endpoints {
    static object Try(Func<object> f) {
        try { return f(); } catch (Exception e) { return e.GetType().Name; }
    }
    static object[] Row(NetworkEndpoint e) => new[] { Try(() => e.ToString()), Try(() => e.Address), Try(() => e.Port), Try(() => e.Family.ToString()), Try(() => e.IsValid), Try(() => e.IsAny), Try(() => e.IsLoopback) };
    public static IEnumerator Run(Oracle o) {
        o.Write("endpoint default", Row(default));
        o.Write("endpoint any", Row(NetworkEndpoint.AnyIpv4));
        o.Write("endpoint any6", Row(NetworkEndpoint.AnyIpv6));
        o.Write("endpoint loopback", Row(NetworkEndpoint.LoopbackIpv4));
        o.Write("endpoint loopback6", Row(NetworkEndpoint.LoopbackIpv6));
        o.Write("endpoint port", Row(NetworkEndpoint.LoopbackIpv4.WithPort(9000)));
        foreach (var text in new[] { "127.0.0.1", "10.1.2.3", "0.0.0.0", "255.255.255.255", "256.0.0.1", "1.2.3", "1.2.3.4.5", "", " 1.2.3.4", "01.2.3.4", "localhost", "example.com", "1.2.3.4:5", "::1", "::", "2001:db8::1", "2001:DB8:0:0:1:0:0:1", "fe80::1:2:3:4", "1:2:3:4:5:6:7:8", "1:2:3", "::ffff:1.2.3.4", "[::1]" }) {
            var ok = NetworkEndpoint.TryParse(text, 7777, out var e);
            o.Write("endpoint try " + text, ok, Row(e));
        }
        o.Write("endpoint parse", Row(NetworkEndpoint.Parse("192.168.0.7", 80)), Row(NetworkEndpoint.Parse("nobody", 80)));
        o.Write("endpoint equal", NetworkEndpoint.Parse("127.0.0.1", 5) == NetworkEndpoint.LoopbackIpv4.WithPort(5), NetworkEndpoint.Parse("127.0.0.1", 5) == NetworkEndpoint.Parse("127.0.0.1", 6), NetworkEndpoint.Parse("127.0.0.1", 5) != NetworkEndpoint.Parse("127.0.0.2", 5));
        yield break;
    }
}
