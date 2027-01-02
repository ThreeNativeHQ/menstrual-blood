//! The server of test/network.mjs: wire v1 over WebTransport and WebSocket, on one port number.
//! network-test-server [no-udp]   With no-udp it takes the UDP packets and gives no answer, as a firewall does.
//! The first line is: ready <port> <SHA-256 of the certificate>
//!
//! It takes the protocol test/1 and the credential "me". The path selects what it does after the handshake:
//!   /echo    sends each message back on its channel
//!   /broken  answers the first message with a frame of another version
//!   /bye     closes at the first message
//!   /exit    ends the program at the first message, without a goodbye
//!   /stall   reads nothing for 2 seconds after the first message. It sends back the first 4 bytes of each message
//! At the end of a connection it prints: gone <transport> <path> <messages> <bytes of their payloads>
//! It closes a connection with a frame that is wrong, and prints why: "fault <text>".

use std::net::{Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::Mutex;
use tokio::time::sleep;
use tokio_rustls::TlsAcceptor;
use tokio_rustls::rustls::ServerConfig as TlsConfig;
use tokio_rustls::rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use wtransport::endpoint::IncomingSession;
use wtransport::{Endpoint, Identity, RecvStream, SendStream, ServerConfig};

const HELLO: u8 = 1;
const WELCOME: u8 = 2;
const BIND: u8 = 3;
const BOUND: u8 = 4;
const DATA: u8 = 16;

struct Frame {
    kind: u8,
    channel: u16,
    payload: Vec<u8>,
}

fn frame(kind: u8, channel: u16, payload: &[u8]) -> Vec<u8> {
    let mut bytes = vec![1, kind];
    bytes.extend(channel.to_be_bytes());
    bytes.extend((payload.len() as u32).to_be_bytes());
    bytes.extend(payload);
    bytes
}
/// The kind, the channel and the length of the payload.
fn head(bytes: &[u8]) -> Result<(u8, u16, usize), String> {
    if bytes.len() < 8 || bytes[0] != 1 {
        return Err(format!("a bad header: {:?}", &bytes[..bytes.len().min(8)]));
    }
    Ok((bytes[1], u16::from_be_bytes([bytes[2], bytes[3]]), u32::from_be_bytes(bytes[4..8].try_into().unwrap()) as usize))
}
fn whole(bytes: &[u8]) -> Result<Frame, String> {
    let (kind, channel, length) = head(bytes)?;
    if bytes.len() != 8 + length {
        return Err("a bad length".into());
    }
    Ok(Frame { kind, channel, payload: bytes[8..].to_vec() })
}

/// The channels that are reliable, and the WELCOME. Err is the reason for the client.
fn answer(hello: &Frame) -> Result<(Vec<u16>, Vec<u8>), String> {
    if hello.kind != HELLO || hello.channel != 0 {
        return Err("no HELLO".into());
    }
    let mut hello: Value = serde_json::from_slice(&hello.payload).map_err(|error| error.to_string())?;
    if hello["applicationProtocol"] != "test/1" {
        return Err("another protocol".into());
    }
    if hello["credential"] != "me" {
        return Err("a bad credential".into());
    }
    let reliable = hello["channels"].as_array().ok_or("no channels")?.iter().filter(|c| c["delivery"] == "reliable-ordered");
    let reliable = reliable.map(|c| c["id"].as_u64().unwrap() as u16).collect();
    hello.as_object_mut().unwrap().remove("credential");
    hello["sessionId"] = json!("0123456789abcdef0123456789abcdef");
    Ok((reliable, hello.to_string().into_bytes()))
}

/// The answer to a message.
fn back(path: &str, channel: u16, payload: &[u8]) -> Vec<u8> {
    match path {
        "/broken" => vec![9; 12],
        "/stall" => frame(DATA, channel, &payload[..4]),
        _ => frame(DATA, channel, payload),
    }
}

// The random numbers of ring are enough for a test.
#[allow(deprecated)]
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let identity = Identity::self_signed(["localhost", "127.0.0.1"]).unwrap();
    let certificate = identity.certificate_chain().as_slice()[0].clone();
    let hash: String = certificate.hash().as_ref().iter().map(|byte| format!("{byte:02x}")).collect();
    let key = PrivateKeyDer::from(PrivatePkcs8KeyDer::from(identity.private_key().secret_der().to_vec()));
    let tls = TlsConfig::builder_with_provider(tokio_rustls::rustls::crypto::ring::default_provider().into()).with_safe_default_protocol_versions().unwrap();
    let tls = tls.with_no_client_auth().with_single_cert(vec![CertificateDer::from(certificate.der().to_vec())], key).unwrap();
    let tls = TlsAcceptor::from(Arc::new(tls));
    let tcp = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let address = tcp.local_addr().unwrap();
    let silent = std::env::args().nth(1).as_deref() == Some("no-udp");
    if silent {
        let udp = UdpSocket::bind(address).await.unwrap();
        tokio::spawn(async move {
            let mut buffer = [0; 2048];
            while udp.recv(&mut buffer).await.is_ok() {}
        });
    } else {
        tokio::spawn(quic(address, identity));
    }
    println!("ready {} {hash}", address.port());
    loop {
        let (tcp, _) = tcp.accept().await.unwrap();
        let tls = tls.clone();
        tokio::spawn(async move {
            let _ = tcp.set_nodelay(true);
            // The first byte of TLS is 22. So https and http have the same port.
            let mut first = [0];
            match tcp.peek(&mut first).await {
                Ok(1) if first[0] == 22 => {
                    if let Ok(stream) = tls.accept(tcp).await {
                        websocket(stream).await;
                    }
                }
                Ok(1) => websocket::<TcpStream>(tcp).await,
                _ => {}
            }
        });
    }
}

// ---------- WebSocket ----------

async fn websocket<S: AsyncRead + AsyncWrite + Unpin>(stream: S) {
    let mut path = String::new();
    // Refusing a path has the type of the library.
    #[allow(clippy::result_large_err)]
    let accept = |request: &Request, response: Response| {
        path = request.uri().path().into();
        Ok(response)
    };
    let Ok(mut socket) = tokio_tungstenite::accept_hdr_async(stream, accept).await else { return };
    println!("open WebSocket {path}");
    let mut bound: Option<Vec<u16>> = None;
    let mut waiting = vec![];
    let mut fresh = true;
    let (mut messages, mut size) = (0, 0);
    while let Some(Ok(message)) = socket.next().await {
        let bytes = match message {
            Message::Binary(bytes) => bytes,
            Message::Close(_) => break,
            _ => continue,
        };
        let got = whole(&bytes);
        let reply: Result<Vec<u8>, String> = match (&mut bound, got) {
            (_, Err(reason)) => Err(reason),
            (None, Ok(hello)) => answer(&hello).map(|(reliable, welcome)| {
                waiting = reliable.clone();
                bound = Some(reliable);
                frame(WELCOME, 0, &welcome)
            }),
            (Some(_), Ok(got)) if got.kind == BIND => {
                if waiting.first() == Some(&got.channel) && got.payload.is_empty() {
                    waiting.remove(0);
                    Ok(frame(BOUND, got.channel, &[]))
                } else {
                    Err(format!("BIND of channel {}", got.channel))
                }
            }
            (Some(_), Ok(got)) if got.kind == DATA && waiting.is_empty() => {
                messages += 1;
                size += got.payload.len();
                if fresh {
                    match path.as_str() {
                        "/exit" => std::process::exit(0),
                        "/stall" => sleep(Duration::from_secs(2)).await,
                        "/bye" => {
                            let _ = socket.close(Some(CloseFrame { code: 1000.into(), reason: "bye".into() })).await;
                            break;
                        }
                        _ => {}
                    }
                }
                fresh = false;
                Ok(back(&path, got.channel, &got.payload))
            }
            (Some(_), Ok(got)) => Err(format!("kind {} on channel {}", got.kind, got.channel)),
        };
        match reply {
            Ok(bytes) => {
                if socket.send(Message::Binary(bytes.into())).await.is_err() {
                    break;
                }
            }
            Err(reason) => {
                println!("fault {reason}");
                let _ = socket.close(Some(CloseFrame { code: 4001.into(), reason: reason.into() })).await;
                break;
            }
        }
    }
    // The closing handshake.
    while let Some(Ok(_)) = socket.next().await {}
    println!("gone WebSocket {path} {messages} {size}");
}

// ---------- WebTransport ----------

async fn quic(address: SocketAddr, identity: Identity) {
    let config = ServerConfig::builder().with_bind_address(address).with_identity(identity);
    let endpoint = Endpoint::server(config.keep_alive_interval(Some(Duration::from_secs(3))).build()).unwrap();
    loop {
        tokio::spawn(webtransport(endpoint.accept().await));
    }
}
async fn read_frame(stream: &mut RecvStream) -> Result<Frame, String> {
    let mut bytes = [0; 8];
    stream.read_exact(&mut bytes).await.map_err(|error| error.to_string())?;
    let (kind, channel, length) = head(&bytes)?;
    if length > 65536 {
        return Err(format!("a frame of {length} bytes"));
    }
    let mut payload = vec![0; length];
    stream.read_exact(&mut payload).await.map_err(|error| error.to_string())?;
    Ok(Frame { kind, channel, payload })
}
async fn webtransport(session: IncomingSession) {
    let Ok(request) = session.await else { return };
    let path = request.path().to_string();
    let Ok(connection) = request.accept().await else { return };
    println!("open WebTransport {path}");
    let Ok((mut control, mut from)) = connection.accept_bi().await else { return };
    let welcome = match read_frame(&mut from).await {
        Ok(hello) => answer(&hello),
        Err(reason) => Err(reason),
    };
    let reliable = match welcome {
        Ok((reliable, welcome)) => {
            let _ = control.write_all(&frame(WELCOME, 0, &welcome)).await;
            reliable
        }
        Err(reason) => {
            println!("fault {reason}");
            connection.close(4001u32.into(), reason.as_bytes());
            return;
        }
    };
    let mut streams = vec![];
    for channel in reliable {
        let Ok((mut send, mut receive)) = connection.accept_bi().await else { return };
        match read_frame(&mut receive).await {
            Ok(bind) if bind.kind == BIND && bind.channel == channel && bind.payload.is_empty() => {}
            other => {
                println!("fault no BIND of channel {channel}: {}", other.err().unwrap_or_default());
                connection.close(4001u32.into(), b"no BIND");
                return;
            }
        }
        let _ = send.write_all(&frame(BOUND, channel, &[])).await;
        streams.push((channel, send, receive));
    }
    let fresh = Arc::new(Mutex::new(true));
    let count = Arc::new([AtomicUsize::new(0), AtomicUsize::new(0)]);
    for (channel, send, receive) in streams {
        tokio::spawn(stream(path.clone(), connection.clone(), fresh.clone(), count.clone(), channel, send, receive));
    }
    while let Ok(datagram) = connection.receive_datagram().await {
        match whole(&datagram) {
            Ok(got) if got.kind == DATA => {
                let _ = connection.send_datagram(datagram.payload());
            }
            _ => println!("fault a bad datagram"),
        }
    }
    drop((control, from));
    // The streams read what came before the end.
    sleep(Duration::from_millis(100)).await;
    println!("gone WebTransport {path} {} {}", count[0].load(Ordering::Relaxed), count[1].load(Ordering::Relaxed));
}
async fn stream(path: String, connection: wtransport::Connection, fresh: Arc<Mutex<bool>>, count: Arc<[AtomicUsize; 2]>, channel: u16, mut send: SendStream, mut receive: RecvStream) {
    while let Ok(got) = read_frame(&mut receive).await {
        if got.kind != DATA || got.channel != channel {
            println!("fault kind {} on channel {}", got.kind, got.channel);
            connection.close(4001u32.into(), b"a bad frame");
            return;
        }
        count[0].fetch_add(1, Ordering::Relaxed);
        count[1].fetch_add(got.payload.len(), Ordering::Relaxed);
        if std::mem::take(&mut *fresh.lock().await) {
            match path.as_str() {
                "/exit" => std::process::exit(0),
                "/stall" => sleep(Duration::from_secs(2)).await,
                "/bye" => return connection.close(0u32.into(), b"bye"),
                _ => {}
            }
        }
        if send.write_all(&back(&path, channel, &got.payload)).await.is_err() {
            return;
        }
    }
}
