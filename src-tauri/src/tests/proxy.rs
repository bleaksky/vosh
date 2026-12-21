//! The link through the game's proxy on Cloudflare, through the real
//! session against a fake proxy on a local port: the game's text and
//! GMCP come through, a line goes as a text frame, a drop comes back to
//! the session the proxy held, and a close that names another window
//! takes no redial. A relay that splits the fake game's writes into
//! frames as `web/internal/proxy/proxy.go` does shows a pinned prompt as
//! a socket does, with the GA the proxy passes on and without it.

use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::Message;
use vosh_prompt::testkit::{Build, Options};

use super::fake_mud::harness::Harness;
use crate::sessions::SessionId;

/// What a test tells the link the fake proxy plays now.
enum Push {
    /// Send this frame.
    Frame(Message),
    /// Close with this code.
    Close(u16),
    /// Drop the socket with no close, as a lost network does.
    Cut,
}

/// A fake proxy on a local port, which names a session by a token and
/// takes it back when a link sends it, unless `forget` is set.
struct FakeProxy {
    port: u16,
    /// The address each link asked for, with its query.
    asked: Arc<StdMutex<Vec<String>>>,
    /// Every frame Vosh sent, in order.
    heard: Arc<StdMutex<Vec<Message>>>,
    /// The link that plays now.
    link: Arc<StdMutex<Option<mpsc::UnboundedSender<Push>>>>,
    /// The proxy forgot every session, as after 5 minutes.
    forget: Arc<std::sync::atomic::AtomicBool>,
}

impl FakeProxy {
    async fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a port");
        let port = listener.local_addr().expect("the port").port();
        let proxy = Self {
            port,
            asked: Arc::default(),
            heard: Arc::default(),
            link: Arc::default(),
            forget: Arc::default(),
        };
        let (asked, heard, link, forget) = (
            proxy.asked.clone(),
            proxy.heard.clone(),
            proxy.link.clone(),
            proxy.forget.clone(),
        );
        tokio::spawn(async move {
            let mut count = 0;
            while let Ok((socket, _)) = listener.accept().await {
                count += 1;
                let uri = Arc::new(StdMutex::new(String::new()));
                let seen = uri.clone();
                // The handshake's error type is the library's own.
                #[allow(clippy::result_large_err)]
                let callback =
                    move |req: &Request, resp: Response| -> Result<Response, ErrorResponse> {
                        *seen.lock().expect("the uri") = req.uri().to_string();
                        Ok(resp)
                    };
                let Ok(mut ws) = tokio_tungstenite::accept_hdr_async(socket, callback).await else {
                    continue;
                };
                let uri = uri.lock().expect("the uri").clone();
                asked.lock().expect("the asks").push(uri.clone());
                let kept = uri.split_once("session=").map(|(_, t)| t.to_string());
                let token = match kept {
                    Some(t) if !forget.load(std::sync::atomic::Ordering::SeqCst) => t,
                    _ => format!("t{count}"),
                };
                let session = json!({"package": "Proxy.Session", "data": {"token": token}});
                if ws.send(Message::text(session.to_string())).await.is_err() {
                    continue;
                }
                let (tx, mut rx) = mpsc::unbounded_channel();
                *link.lock().expect("the link") = Some(tx);
                let heard = heard.clone();
                tokio::spawn(async move {
                    loop {
                        tokio::select! {
                            frame = ws.next() => match frame {
                                Some(Ok(msg)) => {
                                    if let Message::Text(text) = &msg {
                                        if let Some(t) = text.as_str().strip_prefix("\0ping ") {
                                            let t: u64 = t.parse().unwrap_or_default();
                                            let pong = json!({"package": "Proxy.Pong", "data": {"t": t}});
                                            let _ = ws.send(Message::text(pong.to_string())).await;
                                        }
                                    }
                                    heard.lock().expect("the frames").push(msg);
                                }
                                _ => return,
                            },
                            push = rx.recv() => match push {
                                Some(Push::Frame(msg)) => { let _ = ws.send(msg).await; }
                                Some(Push::Close(code)) => {
                                    let _ = ws.close(Some(CloseFrame {
                                        code: CloseCode::from(code),
                                        reason: "".into(),
                                    })).await;
                                    return;
                                }
                                Some(Push::Cut) | None => return,
                            },
                        }
                    }
                });
            }
        });
        proxy
    }

    fn push(&self, push: Push) {
        if let Some(link) = self.link.lock().expect("the link").as_ref() {
            let _ = link.send(push);
        }
    }

    fn text(&self, line: &str) {
        self.push(Push::Frame(Message::binary(line.as_bytes().to_vec())));
    }

    fn gmcp(&self, package: &str, data: serde_json::Value) {
        let frame = json!({"package": package, "data": data});
        self.push(Push::Frame(Message::text(frame.to_string())));
    }

    fn heard_text(&self) -> Vec<String> {
        self.heard
            .lock()
            .expect("the frames")
            .iter()
            .filter_map(|m| match m {
                Message::Text(t) => Some(t.as_str().to_string()),
                _ => None,
            })
            .collect()
    }

    fn heard_binary(&self) -> Vec<Vec<u8>> {
        self.heard
            .lock()
            .expect("the frames")
            .iter()
            .filter_map(|m| match m {
                Message::Binary(b) => Some(b.to_vec()),
                _ => None,
            })
            .collect()
    }
}

/// The first session plays through `proxy`, with Orla in play.
async fn through(proxy: &FakeProxy) -> Harness {
    let h = Harness::new(Options {
        name: "Orla".into(),
        ..Options::new(Build::New)
    })
    .await;
    h.state.selected_profile().await.cloudflare = true;
    *h.state.proxy_url.lock().expect("the url") =
        Some(format!("ws://127.0.0.1:{}/play/ws", proxy.port));
    h.connect().await;
    proxy.text("Welcome through the proxy, Orla.\r\n");
    proxy.gmcp("Char.Vitals", json!({"hp": 1020, "maxhp": 1020}));
    h.until_shown("Welcome through the proxy, Orla.").await;
    h
}

/// Hold the redial clock, so a test reads each wait a series asks for.
fn hold_redials(
    h: &Harness,
) -> mpsc::UnboundedReceiver<(SessionId, Duration, oneshot::Sender<()>)> {
    let (tx, rx) = mpsc::unbounded_channel();
    *h.state.redial_clock.lock().expect("the clock") = Some(tx);
    rx
}

async fn next_wait(
    clock: &mut mpsc::UnboundedReceiver<(SessionId, Duration, oneshot::Sender<()>)>,
) -> (SessionId, Duration, oneshot::Sender<()>) {
    tokio::time::timeout(Duration::from_secs(5), clock.recv())
        .await
        .expect("a wait came")
        .expect("the clock is held")
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_game_comes_through_and_a_line_goes_as_a_text_frame() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let proxy = FakeProxy::start().await;
    let h = through(&proxy).await;
    h.until("the hello", |_| {
        proxy
            .heard_binary()
            .iter()
            .any(|b| b.windows(10).any(|w| w == b"Core.Hello"))
    })
    .await;
    h.type_line("look").await;
    h.until("the line", |_| {
        proxy.heard_text().contains(&"look".to_string())
    })
    .await;
    // The first ping goes as the proxy's, and its pong gives a reading.
    h.until("a ping", |_| {
        proxy.heard_text().iter().any(|t| t.starts_with("\0ping "))
    })
    .await;
    // No option talk reaches the proxy, nor any line end.
    for frame in proxy.heard_binary() {
        assert!(!frame.starts_with(&[255, 253]), "{frame:?}");
        assert!(!frame.starts_with(&[255, 251]), "{frame:?}");
    }
    assert!(!proxy.heard_text().iter().any(|t| t.ends_with('\n')));
    // The link asked for no session it did not have.
    assert_eq!(*proxy.asked.lock().expect("the asks"), ["/play/ws"]);
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_password_prompt_hides_what_you_type() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let proxy = FakeProxy::start().await;
    let h = through(&proxy).await;
    proxy.gmcp("Proxy.Echo", json!({"enabled": false}));
    h.until("the masked field", |h| {
        h.events_of(h.first, "session://input-mode")
            .iter()
            .any(|e| e["password"] == true)
    })
    .await;
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_drop_comes_back_to_the_session_the_proxy_held() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let proxy = FakeProxy::start().await;
    let h = through(&proxy).await;
    let mut clock = hold_redials(&h);
    proxy.push(Push::Cut);
    let (session, wait, go) = next_wait(&mut clock).await;
    assert_eq!((session, wait), (h.first, Duration::from_secs(3)));
    let _ = go.send(());
    h.until_shown("[back through Cloudflare, the game kept your character]")
        .await;
    assert_eq!(
        *proxy.asked.lock().expect("the asks"),
        ["/play/ws", "/play/ws?session=t1"]
    );
    // What you missed follows on the same link.
    proxy.text("Tolliver arrives from the south.\r\n");
    h.until_shown("Tolliver arrives from the south.").await;
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_session_the_proxy_let_go_says_to_log_in_again() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let proxy = FakeProxy::start().await;
    let h = through(&proxy).await;
    let mut clock = hold_redials(&h);
    proxy
        .forget
        .store(true, std::sync::atomic::Ordering::SeqCst);
    proxy.push(Push::Cut);
    let (_, _, go) = next_wait(&mut clock).await;
    let _ = go.send(());
    h.until_shown("[the session Cloudflare held has ended, log in again]")
        .await;
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_close_that_names_another_window_takes_no_redial() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let proxy = FakeProxy::start().await;
    let h = through(&proxy).await;
    let mut clock = hold_redials(&h);
    proxy.push(Push::Close(4001));
    h.until("the decline", |h| {
        h.events_of(h.first, crate::app::events::RECONNECT)
            .iter()
            .any(|e| e["kind"] == "declined")
    })
    .await;
    assert_eq!(
        h.events_of(h.first, crate::app::events::RECONNECT)
            .last()
            .cloned(),
        Some(json!({"kind": "declined", "why": "taken"}))
    );
    let disconnects: Vec<_> = h
        .events_of(h.first, "session://state")
        .into_iter()
        .filter(|s| s["kind"] == "disconnected")
        .collect();
    assert_eq!(
        disconnects,
        [json!({"kind": "disconnected", "reason": "another window took this session"})]
    );
    let asked = tokio::time::timeout(Duration::from_millis(400), clock.recv()).await;
    assert!(asked.is_err(), "no redial should wait");
    h.finish(grid).await;
}

/// A relay to the fake game on `mud`, which turns the game's telnet into
/// frames as the game's proxy does: the text of each read of the game as
/// a binary frame, cut at each GMCP package, which goes as a JSON frame,
/// and the echo as `Proxy.Echo`. The proxy drops every other telnet
/// command. `ga` says it passes the GA on as `Proxy.GA`. The frames of
/// one read go in one write, as the proxy sends them back to back.
async fn relay(mud: u16, ga: bool) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a port");
    let port = listener.local_addr().expect("the port").port();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            let Ok(ws) = tokio_tungstenite::accept_async(socket).await else {
                continue;
            };
            let Ok(game) = TcpStream::connect(("127.0.0.1", mud)).await else {
                continue;
            };
            let (mut from_game, mut to_game) = game.into_split();
            let (mut sink, mut stream) = ws.split();
            let (frames, mut out) = mpsc::unbounded_channel::<Vec<Message>>();
            let (game_bytes, mut game_out) = mpsc::unbounded_channel::<Vec<u8>>();
            let session = json!({"package": "Proxy.Session", "data": {"token": "r1"}});
            let _ = frames.send(vec![Message::text(session.to_string())]);
            tokio::spawn(async move {
                while let Some(batch) = out.recv().await {
                    for frame in batch {
                        if sink.feed(frame).await.is_err() {
                            return;
                        }
                    }
                    if sink.flush().await.is_err() {
                        return;
                    }
                }
            });
            tokio::spawn(async move {
                while let Some(bytes) = game_out.recv().await {
                    if to_game.write_all(&bytes).await.is_err() {
                        return;
                    }
                }
            });
            let (to_ws, to_mud) = (frames.clone(), game_bytes.clone());
            tokio::spawn(async move {
                let mut telnet = Telnet::default();
                let mut buf = [0u8; 8192];
                loop {
                    let n = match from_game.read(&mut buf).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => n,
                    };
                    let (batch, answer) = telnet.feed(&buf[..n], ga);
                    if !answer.is_empty() {
                        let _ = to_mud.send(answer);
                    }
                    if !batch.is_empty() && to_ws.send(batch).is_err() {
                        return;
                    }
                }
            });
            tokio::spawn(async move {
                while let Some(Ok(msg)) = stream.next().await {
                    match msg {
                        Message::Text(text) => {
                            if let Some(t) = text.as_str().strip_prefix("\0ping ") {
                                let t: u64 = t.parse().unwrap_or_default();
                                let pong = json!({"package": "Proxy.Pong", "data": {"t": t}});
                                let _ = frames.send(vec![Message::text(pong.to_string())]);
                                continue;
                            }
                            let mut line = text.as_str().as_bytes().to_vec();
                            if !line.ends_with(b"\n") {
                                line.extend_from_slice(b"\r\n");
                            }
                            let _ = game_bytes.send(line);
                        }
                        Message::Binary(bytes) => {
                            let _ = game_bytes.send(bytes.to_vec());
                        }
                        _ => {}
                    }
                }
            });
        }
    });
    port
}

/// The proxy's telnet reader, `relayMUDToWS` in proxy.go.
#[derive(Default)]
struct Telnet {
    state: u8,
    verb: u8,
    sb: Vec<u8>,
    text: Vec<u8>,
}

impl Telnet {
    const IAC: u8 = 255;
    const SB: u8 = 250;
    const SE: u8 = 240;
    const GA: u8 = 249;
    const EOR: u8 = 239;
    const WILL: u8 = 251;
    const WONT: u8 = 252;
    const DO: u8 = 253;
    const DONT: u8 = 254;
    const ECHO: u8 = 1;
    const GMCP: u8 = 201;

    /// The frames one read of the game comes to, and what the proxy
    /// answers the game.
    fn feed(&mut self, bytes: &[u8], ga: bool) -> (Vec<Message>, Vec<u8>) {
        let mut frames = Vec::new();
        let mut answer = Vec::new();
        for &b in bytes {
            match self.state {
                0 if b == Self::IAC => self.state = 1,
                0 => self.text.push(b),
                1 => {
                    self.state = 0;
                    match b {
                        Self::IAC => self.text.push(b),
                        Self::WILL | Self::WONT | Self::DO | Self::DONT => {
                            self.verb = b;
                            self.state = 2;
                        }
                        Self::SB => {
                            self.flush(&mut frames);
                            self.sb.clear();
                            self.state = 3;
                        }
                        Self::GA | Self::EOR if ga => {
                            self.flush(&mut frames);
                            frames.push(Message::text(r#"{"package":"Proxy.GA"}"#));
                        }
                        _ => {}
                    }
                }
                2 => {
                    self.state = 0;
                    if self.verb == Self::WILL && b == Self::GMCP {
                        answer.extend([Self::IAC, Self::DO, Self::GMCP]);
                    }
                    if b == Self::ECHO && matches!(self.verb, Self::WILL | Self::WONT) {
                        self.flush(&mut frames);
                        let on = self.verb == Self::WONT;
                        let echo = json!({"package": "Proxy.Echo", "data": {"enabled": on}});
                        frames.push(Message::text(echo.to_string()));
                    }
                }
                3 if b == Self::IAC => self.state = 4,
                3 => self.sb.push(b),
                _ => {
                    if b == Self::SE {
                        self.state = 0;
                        self.package(&mut frames);
                    } else if b == Self::IAC {
                        self.sb.push(b);
                        self.state = 3;
                    } else {
                        self.state = 0;
                    }
                }
            }
        }
        self.flush(&mut frames);
        (frames, answer)
    }

    fn flush(&mut self, frames: &mut Vec<Message>) {
        if !self.text.is_empty() {
            frames.push(Message::binary(std::mem::take(&mut self.text)));
        }
    }

    fn package(&mut self, frames: &mut Vec<Message>) {
        let Some((&Self::GMCP, payload)) = self.sb.split_first() else {
            return;
        };
        let payload = String::from_utf8_lossy(payload);
        let Some((package, body)) = payload.split_once(' ') else {
            return;
        };
        let Ok(data) = serde_json::from_str::<serde_json::Value>(body.trim()) else {
            return;
        };
        let frame = json!({"package": package, "data": data});
        frames.push(Message::text(frame.to_string()));
    }
}

/// What the page holds after every output, as `terminalRegion.ts`
/// writes them: the text written, the line ends that wait, and whether
/// a pinned prompt's row is open. An output that writes nothing keeps
/// the longer of its line ends and the ones that wait.
fn page(h: &Harness) -> (String, String, bool) {
    let (mut written, mut waiting, mut pin_row) = (Vec::new(), Vec::new(), false);
    for output in h.events_of(h.first, "session://output") {
        let text = super::latency::decode(output["b64"].as_str().unwrap_or_default());
        let hold = super::latency::decode(output["hold"].as_str().unwrap_or_default());
        if text.is_empty() {
            if hold.len() > waiting.len() {
                waiting = hold;
            }
        } else {
            written.append(&mut waiting);
            written.extend(text);
            waiting = hold;
        }
        pin_row = output["pin_row"] == true;
    }
    (
        String::from_utf8_lossy(&written).into_owned(),
        String::from_utf8_lossy(&waiting).into_owned(),
        pin_row,
    )
}

/// Orla on the fake game, whose prompt packets come between the empty
/// line under a reply and the prompt, as Aabahran sends them, with the
/// prompt pinned. She looks twice. `through` is None for a socket, or
/// whether the relay passes the GA on.
#[allow(clippy::await_holding_lock)]
async fn pinned_looks(through: Option<bool>) -> (String, String, bool) {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let h = Harness::new(Options {
        name: "Orla".into(),
        order: vosh_prompt::testkit::TickOrder::Middle,
        ..Options::new(Build::New)
    })
    .await;
    h.set_prompt(vosh_prompt::PromptConfig {
        show: vosh_prompt::PromptShow::Pinned,
        ..super::fake_mud::harness::codes(vosh_prompt::testkit::mud::PROMPT)
    })
    .await;
    if let Some(ga) = through {
        let port = relay(h.port, ga).await;
        h.state.selected_profile().await.cloudflare = true;
        *h.state.proxy_url.lock().expect("the url") =
            Some(format!("ws://127.0.0.1:{port}/play/ws"));
    }
    h.connect().await;
    let pins = |h: &Harness| {
        h.events_of(h.first, "session://output")
            .iter()
            .filter(|o| o.get("pin").is_some())
            .count()
    };
    h.until("the first prompt pinned", |h| pins(h) >= 1).await;
    for n in 2..=3 {
        h.type_line("look").await;
        h.until("the prompt after the look", |h| pins(h) >= n).await;
    }
    let page = page(&h);
    h.finish(grid).await;
    page
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_pinned_prompt_through_the_proxy_keeps_the_rows_of_a_socket() {
    let socket = pinned_looks(None).await;
    assert!(socket.0.ends_with("[Exits: south]"), "{socket:?}");
    assert_eq!(socket.1, "\r\n\r\n");
    assert_eq!(pinned_looks(Some(true)).await, socket, "with the GA");
    assert_eq!(pinned_looks(Some(false)).await, socket, "without the GA");
}
