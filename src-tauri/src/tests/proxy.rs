//! The link through the game's proxy on Cloudflare, through the real
//! session against a fake proxy on a local port: the game's text and
//! GMCP come through, a line goes as a text frame, a drop comes back to
//! the session the proxy held, and a close that names another window
//! takes no redial.

use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::net::TcpListener;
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
