//! Raw TCP and TLS connection wrappers built on tokio, and the link
//! through the game's proxy on Cloudflare, see [`super::ws`].
//!
//! Returns a [`Stream`] that the session loop reads from and writes to
//! without caring whether the underlying transport is plain, TLS or the
//! proxy's.

use std::sync::Arc;
use std::time::Duration;

use thiserror::Error;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::Instant;
use tokio_rustls::client::TlsStream;
use tokio_rustls::rustls::{ClientConfig, RootCertStore};
use tokio_rustls::TlsConnector;

/// How many lines `buf` ends.
pub(crate) fn lines_in(buf: &[u8]) -> u64 {
    buf.iter().fold(0, |n, b| n + u64::from(*b == b'\n'))
}

use super::round_trip::{Sample, Waits};

/// Hard cap on a connect attempt. Bad hosts and silent firewalls otherwise
/// hang the UI for the OS-level timeout (often minutes).
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Error)]
pub(crate) enum ConnectionError {
    #[error("invalid host name `{0}`")]
    InvalidHost(String),
    #[error("connect timed out after {}s", CONNECT_TIMEOUT.as_secs())]
    Timeout,
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("tls error: {0}")]
    Tls(String),
    /// The proxy on Cloudflare would not open the link, with its reason.
    #[error("{0}")]
    Proxy(String),
}

/// Either a plain TCP stream or a TLS-wrapped one, and when a line of
/// yours last left on it. The session loop owns this and reads or writes
/// through it without branching on the variant.
pub(crate) struct Stream {
    io: Io,
    /// When the last write that ended a line left, the commands you type
    /// and those triggers, timers, the tick and Lua send. A telnet answer
    /// ends no line, so it never counts.
    last_line: Option<Instant>,
    /// How long the oldest line of yours the game has not answered has
    /// waited. Any bytes the game sends answer it, GMCP alone too. See
    /// [`Waits`].
    waits: Waits,
    /// Lines sent on the stream, every one that left and every one held.
    lines_out: u64,
    /// The lines held back while the writing card drives the game's
    /// editor, see [`Stream::hold`].
    held: Option<Vec<u8>>,
    /// The pace of what automation sends, see [`super::pace`].
    pace: super::pace::Pace,
    /// How the profile writes what you send, see [`super::charset`].
    charset: super::charset::Charset,
}

enum Io {
    Tcp(TcpStream),
    Tls(Box<TlsStream<TcpStream>>),
    Ws(Box<super::ws::WsLink>),
}

impl Stream {
    fn new(io: Io) -> Self {
        Self {
            io,
            last_line: None,
            waits: Waits::default(),
            lines_out: 0,
            held: None,
            pace: super::pace::Pace::default(),
            charset: super::charset::Charset::default(),
        }
    }

    /// Write by `charset` from here.
    pub(crate) fn set_charset(&mut self, charset: super::charset::Charset) {
        self.charset = charset;
    }

    /// How the stream writes, and so how the game's text reads.
    pub(crate) fn charset(&self) -> super::charset::Charset {
        self.charset
    }

    pub(crate) async fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let read = match &mut self.io {
            Io::Tcp(s) => s.read(buf).await,
            Io::Tls(s) => s.read(buf).await,
            Io::Ws(s) => s.read(buf).await,
        };
        if matches!(read, Ok(n) if n > 0) {
            self.waits.heard();
        }
        read
    }

    /// Write `buf`, what automation sends, or hold it while
    /// [`Stream::hold`] holds the lines of the session. Otherwise the
    /// lines go at the pace, see [`super::pace`]. A telnet answer ends no
    /// line, so it never waits.
    pub(crate) async fn write_all(&mut self, buf: &[u8]) -> std::io::Result<()> {
        if !buf.ends_with(b"\n") {
            return self.write_raw(buf).await;
        }
        if let Some(held) = &mut self.held {
            self.lines_out += lines_in(buf);
            held.extend_from_slice(buf);
            return Ok(());
        }
        let now = self.pace.offer(buf, Instant::now());
        if now.is_empty() {
            return Ok(());
        }
        self.write_raw(&now).await
    }

    /// Write `buf` past the hold and the pace, as the writing card's own
    /// lines and the lines you type go. Lines you type start the repeat
    /// count of the pace again.
    pub(crate) async fn write_now(&mut self, buf: &[u8]) -> std::io::Result<()> {
        self.pace.passed(buf);
        self.write_raw(buf).await
    }

    /// Write a `#walk` step past the pace, since the walker sends one at
    /// a time and waits for the room, so a step never waits behind
    /// automation and runs out its time. The writing card's hold still
    /// keeps it, as it keeps every line of automation.
    pub(crate) async fn write_step(&mut self, buf: &[u8]) -> std::io::Result<()> {
        if let Some(held) = &mut self.held {
            if buf.ends_with(b"\n") {
                self.lines_out += lines_in(buf);
                held.extend_from_slice(buf);
                return Ok(());
            }
        }
        self.pace.passed(buf);
        self.write_raw(buf).await
    }

    /// Take the pace a profile sets, lines a second or none.
    pub(crate) fn set_pace(&mut self, per_sec: Option<u32>) {
        self.pace.set(per_sec);
    }

    /// When the next line the pace holds gets its turn. None while the
    /// writing card holds the lines, which holds those too.
    pub(crate) fn pace_due(&self) -> Option<Instant> {
        if self.held.is_some() {
            return None;
        }
        self.pace.next_due()
    }

    /// Send the lines the pace held whose turn came.
    pub(crate) async fn send_paced(&mut self) -> std::io::Result<()> {
        let due = self.pace.due(Instant::now());
        if due.is_empty() {
            return Ok(());
        }
        self.write_raw(&due).await?;
        self.flush().await
    }

    /// How many lines the pace holds.
    pub(crate) fn paced_lines(&self) -> usize {
        self.pace.waiting()
    }

    /// Drop the lines the pace holds, as you asked.
    pub(crate) fn drop_paced(&mut self) {
        self.pace.drop_waiting();
    }

    /// What the pace says once the pass ends.
    pub(crate) fn pace_notices(&mut self) -> Vec<String> {
        self.pace.take_notices()
    }

    /// Write `buf` to the socket as the profile's charset writes it.
    async fn write_raw(&mut self, buf: &[u8]) -> std::io::Result<()> {
        let line = buf.ends_with(b"\n");
        let reached = line && self.kernel().is_some_and(|k| !k.in_flight);
        match &mut self.io {
            Io::Tcp(s) => {
                let bytes = super::charset::encode(self.charset, buf);
                AsyncWriteExt::write_all(s, &bytes).await?;
            }
            Io::Tls(s) => {
                let bytes = super::charset::encode(self.charset, buf);
                AsyncWriteExt::write_all(s.as_mut(), &bytes).await?;
            }
            // The link writes by the charset only the bytes that go raw.
            Io::Ws(s) => s.write(buf, self.charset).await?,
        }
        if line {
            let now = Instant::now();
            self.last_line = Some(now);
            self.waits.sent(now, reached);
            self.lines_out += lines_in(buf);
        }
        Ok(())
    }

    /// The lines sent on the stream so far, held ones included.
    pub(crate) fn lines_out(&self) -> u64 {
        self.lines_out
    }

    /// Hold the lines the session sends from here, the commands triggers,
    /// timers, the tick, Lua and `#walk` send, until [`Stream::release`].
    pub(crate) fn hold(&mut self) {
        // The lines the pace holds wait behind the hold too, so none
        // drains into the game's editor while the card drives it.
        let waiting = self.pace.take_waiting();
        self.lines_out += lines_in(&waiting);
        self.held
            .get_or_insert_with(Vec::new)
            .extend_from_slice(&waiting);
    }

    /// How many lines wait in the hold.
    pub(crate) fn held_lines(&self) -> usize {
        self.held.as_ref().map_or(0, |held| {
            usize::try_from(lines_in(held)).unwrap_or(usize::MAX)
        })
    }

    /// End the hold and send what it kept, in the order it came.
    pub(crate) async fn release(&mut self) -> std::io::Result<()> {
        let Some(held) = self.held.take() else {
            return Ok(());
        };
        if held.is_empty() {
            return Ok(());
        }
        self.lines_out -= lines_in(&held);
        // They are automation's lines, so they go at the pace too.
        let now = self.pace.offer(&held, Instant::now());
        if now.is_empty() {
            return Ok(());
        }
        self.write_raw(&now).await?;
        self.flush().await
    }

    /// The round trip to the game at `now`: `ping`, the round trip of
    /// the game's latest answer to a `Core.Ping`, or the kernel's
    /// smoothed round trip time for the socket before the game answers
    /// one, or how long the oldest line the game has not answered has
    /// waited when that is longer and the link or the game is not
    /// answering. The network still carrying the line is the link not
    /// answering. The game sending nothing at all past the lags it puts
    /// on you, after a line sent at its prompt, is the game not
    /// answering. None where the system does not say and no ping was
    /// answered. The sample says when the wait began when the wait is
    /// the reading. See [`super::round_trip`].
    pub(crate) fn round_trip(&mut self, now: Instant, ping: Option<Duration>) -> Option<Sample> {
        let base = match (self.kernel(), ping) {
            (Some(kernel), Some(ping)) => super::round_trip::kernel::Reading {
                round_trip: ping,
                ..kernel
            },
            (Some(kernel), None) => kernel,
            (None, Some(ping)) => super::round_trip::kernel::Reading {
                round_trip: ping,
                in_flight: false,
            },
            (None, None) => return None,
        };
        Some(self.waits.reading(base, now))
    }

    /// The game's text ended on its prompt, or on something else, so a
    /// line you send next is one it owes an answer or not. See
    /// [`Waits::prompted`].
    pub(crate) fn game_prompted(&mut self, prompted: bool) {
        self.waits.prompted(prompted);
    }

    /// What the kernel says of the game socket, None where it does not.
    fn kernel(&self) -> Option<super::round_trip::kernel::Reading> {
        let tcp = match &self.io {
            Io::Tcp(s) => s,
            Io::Tls(s) => s.get_ref().0,
            Io::Ws(s) => s.tcp()?,
        };
        super::round_trip::kernel::read(tcp)
    }

    /// When a line of yours last left for the game, None before the first.
    pub(crate) fn last_line(&self) -> Option<Instant> {
        self.last_line
    }

    pub(crate) async fn flush(&mut self) -> std::io::Result<()> {
        match &mut self.io {
            Io::Tcp(s) => AsyncWriteExt::flush(s).await,
            Io::Tls(s) => AsyncWriteExt::flush(s.as_mut()).await,
            Io::Ws(s) => s.flush().await,
        }
    }

    pub(crate) async fn shutdown(&mut self) -> std::io::Result<()> {
        match &mut self.io {
            Io::Tcp(s) => AsyncWriteExt::shutdown(s).await,
            Io::Tls(s) => AsyncWriteExt::shutdown(s.as_mut()).await,
            Io::Ws(s) => s.close().await,
        }
    }

    /// Non-blocking read. Used by the session loop after a read error to
    /// scoop any bytes still buffered in the kernel recv queue before
    /// tearing the connection down. Returns `WouldBlock` when nothing is
    /// available right now (the caller should stop draining).
    ///
    /// Only meaningful for plain TCP. TLS framing makes a single
    /// non-blocking read unable to surface application bytes in
    /// isolation, so the TLS variant always reports `WouldBlock` and the
    /// caller falls back to its normal error path. The proxy's link is
    /// framed too.
    pub(crate) fn try_read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        match &mut self.io {
            Io::Tcp(s) => s.try_read(buf),
            Io::Tls(_) | Io::Ws(_) => Err(std::io::Error::new(
                std::io::ErrorKind::WouldBlock,
                "try_read not supported on framed streams",
            )),
        }
    }

    /// The link through the proxy on Cloudflare, None on a plain or TLS
    /// socket.
    pub(crate) fn proxy(&self) -> Option<&super::ws::WsLink> {
        match &self.io {
            Io::Ws(s) => Some(s),
            Io::Tcp(_) | Io::Tls(_) => None,
        }
    }
}

/// Open a connection. Returns a [`Stream`] ready for the session loop.
/// Bounded by `CONNECT_TIMEOUT` so the UI cannot hang forever on a bad host.
pub(crate) async fn connect(host: &str, port: u16, tls: bool) -> Result<Stream, ConnectionError> {
    let attempt = async {
        let tcp = TcpStream::connect((host, port)).await?;
        tcp.set_nodelay(true)?;

        if !tls {
            return Ok::<Stream, ConnectionError>(Stream::new(Io::Tcp(tcp)));
        }

        let server_name = rustls_pki_types::ServerName::try_from(host.to_string())
            .map_err(|_| ConnectionError::InvalidHost(host.to_string()))?;

        let config = build_tls_config()?;
        let connector = TlsConnector::from(Arc::new(config));
        let tls_stream = connector
            .connect(server_name, tcp)
            .await
            .map_err(|e| ConnectionError::Tls(e.to_string()))?;
        Ok(Stream::new(Io::Tls(Box::new(tls_stream))))
    };

    match tokio::time::timeout(CONNECT_TIMEOUT, attempt).await {
        Ok(result) => result,
        Err(_) => Err(ConnectionError::Timeout),
    }
}

/// Open the link through the game's proxy at `url`, with the token of a
/// session the proxy may still hold. Bounded by `CONNECT_TIMEOUT` as a
/// plain connect is.
pub(crate) async fn connect_proxy(
    url: &str,
    token: Option<&str>,
) -> Result<Stream, ConnectionError> {
    let attempt = super::ws::WsLink::open(url, token, Arc::new(build_tls_config()?));
    match tokio::time::timeout(CONNECT_TIMEOUT, attempt).await {
        Ok(Ok(link)) => Ok(Stream::new(Io::Ws(Box::new(link)))),
        Ok(Err(reason)) => Err(ConnectionError::Proxy(reason)),
        Err(_) => Err(ConnectionError::Timeout),
    }
}

/// The TLS settings of a game socket and of the link through the
/// proxy. Two crypto backends are built in, aws-lc-rs by default and ring
/// for the updater, so rustls cannot pick one alone, and a build that
/// left it to rustls panicked here until the updater had installed ring.
/// Vosh names its own.
fn build_tls_config() -> Result<ClientConfig, ConnectionError> {
    let mut roots = RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = tokio_rustls::rustls::crypto::aws_lc_rs::default_provider();
    Ok(ClientConfig::builder_with_provider(Arc::new(provider))
        .with_safe_default_protocol_versions()
        .map_err(|e| ConnectionError::Tls(e.to_string()))?
        .with_root_certificates(roots)
        .with_no_client_auth())
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use tokio::time::Instant;

    use super::super::round_trip::{HELD_AT_MOST, SLOW};
    use super::connect;

    /// The TLS settings build with both crypto backends built in and none
    /// installed for the process, as before the updater's first check.
    #[test]
    fn the_tls_settings_build_without_a_default_backend() {
        assert!(super::build_tls_config().is_ok());
    }

    /// The kernel reads the round trip on the systems Vosh ships for. A
    /// line the game's machine acknowledged reached the game, so while
    /// the game holds it unanswered, as it holds what you type ahead
    /// while a skill lags you (`ch->wait` in comm.c), the reading stays
    /// the link's and no stall counts.
    #[cfg(any(target_os = "macos", target_os = "linux", windows))]
    #[tokio::test]
    async fn a_line_the_game_holds_is_no_stall() {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a port");
        let port = listener.local_addr().expect("an address").port();
        let game = tokio::spawn(async move { listener.accept().await.expect("a client").0 });
        let mut stream = connect("127.0.0.1", port, false).await.expect("the game");
        let mut game = game.await.expect("the game task");

        let fine = stream
            .round_trip(Instant::now(), None)
            .expect("a reading")
            .reading;
        assert!(fine < SLOW, "{fine:?}");

        // A bash lags you, and you type ahead. The game reads both lines
        // and answers neither for 400 ms.
        stream.write_all(b"kick\r\n").await.expect("the line");
        stream.write_all(b"look\r\n").await.expect("the line");
        let mut lines = [0u8; 12];
        game.read_exact(&mut lines)
            .await
            .expect("the game hears them");
        tokio::time::sleep(Duration::from_millis(400)).await;
        let held = stream
            .round_trip(Instant::now(), None)
            .expect("a reading")
            .reading;
        assert!(held < SLOW, "{held:?}");

        game.write_all(b"You see Tolliver here.\r\n")
            .await
            .expect("the answer");
        let mut buf = [0u8; 64];
        assert!(stream.read(&mut buf).await.expect("the answer") > 0);
        let answered = stream
            .round_trip(Instant::now(), None)
            .expect("a reading")
            .reading;
        assert!(answered < SLOW, "{answered:?}");
    }

    /// A game that reads a line you sent at its prompt and sends nothing
    /// back for longer than the lags it puts on you is not answering, so
    /// the wait counts even though its machine acknowledged the line.
    /// Anything it sends ends the wait, a GMCP packet alone too.
    #[cfg(any(target_os = "macos", target_os = "linux", windows))]
    #[tokio::test]
    async fn a_game_that_says_nothing_past_the_longest_lag_is_a_stall() {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a port");
        let port = listener.local_addr().expect("an address").port();
        let game = tokio::spawn(async move { listener.accept().await.expect("a client").0 });
        let mut stream = connect("127.0.0.1", port, false).await.expect("the game");
        let mut game = game.await.expect("the game task");

        // The session reads the game's prompt and says so.
        stream.game_prompted(true);
        stream.write_all(b"look\r\n").await.expect("the line");
        let mut line = [0u8; 6];
        game.read_exact(&mut line).await.expect("the game hears it");
        let silent = Instant::now() + HELD_AT_MOST + Duration::from_secs(1);
        let stalled = stream.round_trip(silent, None).expect("a reading").reading;
        assert!(stalled >= HELD_AT_MOST, "{stalled:?}");

        let mut gmcp = vec![255, 250, 201];
        gmcp.extend_from_slice(
            br#"Room.Weather {"sky":"rainy","temp":60,"unit":"F","region":"Coastal North"}"#,
        );
        gmcp.extend_from_slice(&[255, 240]);
        game.write_all(&gmcp).await.expect("the packet");
        let mut buf = [0u8; 128];
        assert!(stream.read(&mut buf).await.expect("the packet") > 0);
        let answered = stream.round_trip(silent, None).expect("a reading").reading;
        assert!(answered < SLOW, "{answered:?}");
    }
}
