//! The link through the game's WebSocket proxy on Cloudflare, which a
//! profile that plays The Forsaken Lands can turn on. Your link ends at a
//! Cloudflare site near you, and when it drops the proxy holds the game's
//! connection for 5 minutes and sends what you missed when you come back
//! with the session's token, so a short drop never reaches the game.
//!
//! The proxy already speaks telnet with the game, so its frames carry no
//! telnet. [`WsLink`] turns them into the telnet bytes the session reads
//! from a plain socket, so triggers, the prompt, the log, GMCP and the
//! password field work as they do there:
//!
//! - A binary frame is the game's text, with each 0xFF doubled.
//! - A text frame is JSON, `{"package": ..., "data": ...}`. A GMCP package
//!   becomes its subnegotiation. `Proxy.Echo` becomes IAC WILL ECHO when
//!   the game wants a password and IAC WONT ECHO after. `Proxy.Pong`, the
//!   answer to the proxy's ping, becomes the `Core.Ping` answer the
//!   pinger waits for, see [`super::ping`]. `Proxy.Session` names the
//!   token.
//! - `Proxy.GA` is the GA the game ends a prompt with, IAC GA.
//! - The link starts with IAC WILL GMCP, which the game said to the proxy,
//!   so the hello and the pings start as on a plain socket.
//!
//! One write of the game comes as several frames, since the proxy cuts
//! its text at each GMCP package, and the game sends its prompt packets
//! between the empty line under a reply and the prompt. Read one frame
//! at a time, the line ends before a pinned prompt came without it and
//! showed as an empty row, which a socket never shows. So a frame of text
//! that ends in a line end waits in the link with the frames behind it,
//! and they go out as one read at the GA, or at a frame of text that ends
//! elsewhere, as a prompt such as `> ` does. A proxy that sends no GA
//! leaves them to wait [`HOLD`] at most.
//!
//! What the session writes goes the other way. Each line is a text frame
//! without its line end, and a `Core.Ping` is the proxy's `\0ping`. Other
//! GMCP goes as binary frames, which the proxy passes to the game as they
//! are. Option talk goes nowhere, since the proxy did it, and so does the
//! window size, which nobody tried on this path.

use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::Value as Json;
use tokio::net::TcpStream;
use tokio::time::Instant;
use tokio_rustls::rustls::ClientConfig;
use tokio_tungstenite::tungstenite::{self, Message};
use tokio_tungstenite::{Connector, MaybeTlsStream, WebSocketStream};

use super::charset::{self, Charset};

/// Where the proxy listens.
pub(crate) const URL: &str = "wss://theforsakenlands.com/play/ws";

/// The most bytes one frame to the proxy may hold.
pub(crate) const FRAME_MAX: usize = 4096;

/// The longest a frame of text that ends in a line end waits for the
/// rest of the write it came from. The frames of one write come within a
/// millisecond.
pub(crate) const HOLD: Duration = Duration::from_millis(5);

const IAC: u8 = 255;
const GA: u8 = 249;
const SB: u8 = 250;
const SE: u8 = 240;
const WILL: u8 = 251;
const WONT: u8 = 252;
const DO: u8 = 253;
const DONT: u8 = 254;
const ECHO: u8 = 1;
const GMCP: u8 = 201;

/// How the proxy ended the link.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Closed {
    /// 4001: another connection with the token took the session.
    Taken,
    /// 1000: the game ended the session, as after a quit.
    Ended,
    /// 1011: the proxy cannot reach the game.
    Down,
    /// Any other code, or none.
    Other(Option<u16>),
}

impl Closed {
    fn of(code: Option<u16>) -> Self {
        match code {
            Some(4001) => Self::Taken,
            Some(1000) => Self::Ended,
            Some(1011) => Self::Down,
            other => Self::Other(other),
        }
    }

    /// What the terminal says of it, in brackets as any drop.
    pub(crate) fn reason(&self) -> String {
        match self {
            Self::Taken => "another window took this session".into(),
            Self::Ended => "the game closed the session".into(),
            Self::Down => "the game is down, try again later".into(),
            Self::Other(Some(code)) => format!("the proxy closed the connection, code {code}"),
            Self::Other(None) => "the proxy closed the connection".into(),
        }
    }

    /// The session ends with the link, so its token is no use again.
    pub(crate) fn ends_session(&self) -> bool {
        matches!(self, Self::Taken | Self::Ended)
    }
}

/// What one frame from the proxy comes to, beside the telnet bytes it
/// adds.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Inbound {
    /// The game's text.
    Text,
    /// A GMCP package or a change of the echo, or nothing.
    Packet,
    /// The GA that ends a prompt.
    Ga,
    /// The answer to the link's ping, which nothing may hold up, since
    /// the pinger times it.
    Pong,
    /// `Proxy.Session` named the session's token.
    Session(String),
    /// The proxy ended the link.
    Closed(Closed),
}

/// Add the telnet bytes `msg` comes to onto `out`.
pub(crate) fn inbound(msg: Message, out: &mut Vec<u8>) -> Inbound {
    match msg {
        Message::Binary(bytes) => {
            escape_into(out, &bytes);
            Inbound::Text
        }
        Message::Text(text) => {
            let Ok(frame) = serde_json::from_str::<Json>(text.as_str()) else {
                tracing::warn!(frame = %text.as_str(), "a text frame from the proxy is not JSON");
                return Inbound::Packet;
            };
            let package = frame["package"].as_str().unwrap_or_default();
            let data = &frame["data"];
            match package {
                "Proxy.Session" => {
                    if let Some(token) = data["token"].as_str() {
                        return Inbound::Session(token.to_string());
                    }
                }
                "Proxy.Echo" => {
                    let hide = data["enabled"] == Json::Bool(false);
                    out.extend([IAC, if hide { WILL } else { WONT }, ECHO]);
                }
                "Proxy.Pong" => {
                    gmcp_into(out, b"Core.Ping");
                    return Inbound::Pong;
                }
                "Proxy.GA" => {
                    out.extend([IAC, GA]);
                    return Inbound::Ga;
                }
                "" => {}
                _ => {
                    let mut body = package.as_bytes().to_vec();
                    if !data.is_null() {
                        body.push(b' ');
                        body.extend_from_slice(data.to_string().as_bytes());
                    }
                    gmcp_into(out, &body);
                }
            }
            Inbound::Packet
        }
        Message::Close(frame) => Inbound::Closed(Closed::of(frame.map(|f| u16::from(f.code)))),
        Message::Ping(_) | Message::Pong(_) | Message::Frame(_) => Inbound::Packet,
    }
}

/// The frames the telnet bytes `buf` the session writes come to, with
/// `t` the number a ping carries. `charset` writes a part line, which
/// goes as raw bytes.
pub(crate) fn outbound(buf: &[u8], charset: Charset, t: u64) -> Vec<Message> {
    let mut frames = Vec::new();
    let mut text: Vec<u8> = Vec::new();
    let mut i = 0;
    while i < buf.len() {
        let byte = buf[i];
        if byte != IAC {
            if byte == b'\n' {
                if text.last() == Some(&b'\r') {
                    text.pop();
                }
                line(&mut frames, &text, charset);
                text.clear();
            } else {
                text.push(byte);
            }
            i += 1;
            continue;
        }
        match buf.get(i + 1).copied() {
            Some(IAC) => {
                text.push(IAC);
                i += 2;
            }
            Some(SB) => {
                let Some(end) = subnegotiation_end(buf, i + 2) else {
                    // A subnegotiation cut short goes nowhere.
                    break;
                };
                if buf.get(i + 2) == Some(&GMCP) {
                    // A part line goes first, as on a plain socket.
                    part(&mut frames, &mut text, charset);
                    let payload = unescape(&buf[i + 3..end]);
                    if super::ping::is_ping(&payload) {
                        frames.push(Message::text(format!("\0ping {t}")));
                    } else {
                        binary(&mut frames, &buf[i..end + 2]);
                    }
                }
                i = end + 2;
            }
            Some(WILL | WONT | DO | DONT) => i += 3,
            Some(_) => i += 2,
            None => i += 1,
        }
    }
    part(&mut frames, &mut text, charset);
    frames
}

/// A line without its line end: a text frame, which the proxy ends, or
/// raw bytes with the line end when it is too long for one frame.
fn line(frames: &mut Vec<Message>, text: &[u8], charset: Charset) {
    if text.len() <= FRAME_MAX {
        frames.push(Message::text(String::from_utf8_lossy(text).into_owned()));
    } else {
        let mut raw = charset::encode(charset, text).into_owned();
        raw.extend_from_slice(b"\r\n");
        binary(frames, &raw);
    }
}

/// A part line with no line end yet goes as raw bytes, written by
/// `charset` as a plain socket writes it.
fn part(frames: &mut Vec<Message>, text: &mut Vec<u8>, charset: Charset) {
    if !text.is_empty() {
        binary(frames, &charset::encode(charset, text));
        text.clear();
    }
}

/// Raw bytes as binary frames of at most [`FRAME_MAX`].
fn binary(frames: &mut Vec<Message>, bytes: &[u8]) {
    for chunk in bytes.chunks(FRAME_MAX) {
        frames.push(Message::binary(chunk.to_vec()));
    }
}

/// Where the IAC of the IAC SE that ends a subnegotiation whose body
/// starts at `from` sits.
fn subnegotiation_end(buf: &[u8], from: usize) -> Option<usize> {
    let mut i = from;
    while i + 1 < buf.len() {
        if buf[i] == IAC {
            if buf[i + 1] == SE {
                return Some(i);
            }
            i += 2;
        } else {
            i += 1;
        }
    }
    None
}

/// A subnegotiation's body with each doubled IAC single.
fn unescape(body: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(body.len());
    let mut i = 0;
    while i < body.len() {
        out.push(body[i]);
        i += if body[i] == IAC && body.get(i + 1) == Some(&IAC) {
            2
        } else {
            1
        };
    }
    out
}

/// `bytes` onto `out` with each 0xFF doubled, as telnet sends it.
fn escape_into(out: &mut Vec<u8>, bytes: &[u8]) {
    for &byte in bytes {
        out.push(byte);
        if byte == IAC {
            out.push(IAC);
        }
    }
}

/// The GMCP subnegotiation of `body` onto `out`.
fn gmcp_into(out: &mut Vec<u8>, body: &[u8]) {
    out.extend([IAC, SB, GMCP]);
    escape_into(out, body);
    out.extend([IAC, SE]);
}

/// A tungstenite error as the session reads a socket error, so a reset
/// reads as a reset.
fn io_error(error: tungstenite::Error) -> std::io::Error {
    use std::io::{Error, ErrorKind};
    use tungstenite::error::ProtocolError;
    match error {
        tungstenite::Error::Io(e) => e,
        tungstenite::Error::ConnectionClosed | tungstenite::Error::AlreadyClosed => {
            Error::from(ErrorKind::UnexpectedEof)
        }
        tungstenite::Error::Protocol(ProtocolError::ResetWithoutClosingHandshake) => {
            Error::from(ErrorKind::ConnectionReset)
        }
        other => Error::other(other),
    }
}

/// One link through the proxy.
/// The telnet bytes the frames came to, on their way to the reads.
#[derive(Debug, Default)]
struct Gather {
    /// Bytes no read took yet, from `taken` on.
    ready: Vec<u8>,
    taken: usize,
    /// Frames of one write of the game that wait for the rest of it,
    /// until `until`.
    held: Vec<u8>,
    until: Option<Instant>,
}

impl Gather {
    fn starting(bytes: Vec<u8>) -> Self {
        Self {
            ready: bytes,
            ..Self::default()
        }
    }

    /// Add the bytes one frame came to, `what` it was, at `now`.
    fn add(&mut self, bytes: Vec<u8>, what: Inbound, now: Instant) {
        match what {
            Inbound::Text if bytes.is_empty() => {}
            // More of the same write may follow. The first frame that
            // waits sets the time, so nothing waits more than HOLD.
            Inbound::Text if line_ends_at_end(&bytes) > 0 => {
                if self.held.is_empty() {
                    self.until = Some(now + HOLD);
                }
                self.held.extend(bytes);
            }
            Inbound::Text | Inbound::Ga => {
                self.ready.append(&mut self.held);
                self.ready.extend(bytes);
                self.until = None;
            }
            Inbound::Packet if !self.held.is_empty() => self.held.extend(bytes),
            _ => self.ready.extend(bytes),
        }
    }

    /// Let what waits go to the reads.
    fn release(&mut self) {
        self.ready.append(&mut self.held);
        self.until = None;
    }

    fn holds(&self) -> bool {
        !self.held.is_empty()
    }

    /// Copy ready bytes into `buf`. None when none are ready.
    fn take(&mut self, buf: &mut [u8]) -> Option<usize> {
        if self.taken >= self.ready.len() {
            return None;
        }
        let n = (self.ready.len() - self.taken).min(buf.len());
        buf[..n].copy_from_slice(&self.ready[self.taken..self.taken + n]);
        self.taken += n;
        if self.taken == self.ready.len() {
            self.ready.clear();
            self.taken = 0;
        }
        Some(n)
    }
}

/// How many bytes at the end of `bytes` are line ends, with the color
/// codes among and after them, when at least one line end is there.
fn line_ends_at_end(bytes: &[u8]) -> usize {
    let mut at = bytes.len();
    let mut ends = false;
    loop {
        match bytes[..at].last() {
            Some(b'\r' | b'\n') => {
                ends = true;
                at -= 1;
            }
            Some(b'm') => {
                let mut start = at - 1;
                while start > 0 && (bytes[start - 1].is_ascii_digit() || bytes[start - 1] == b';') {
                    start -= 1;
                }
                if start >= 2 && bytes[start - 1] == b'[' && bytes[start - 2] == 0x1b {
                    at = start - 2;
                } else {
                    break;
                }
            }
            _ => break,
        }
    }
    if ends {
        bytes.len() - at
    } else {
        0
    }
}

pub(crate) struct WsLink {
    ws: WebSocketStream<MaybeTlsStream<TcpStream>>,
    /// Telnet bytes the frames came to that no read took yet.
    gather: Gather,
    /// The error the link failed with, which the next read gives once
    /// the bytes that waited went out.
    failed: Option<std::io::Error>,
    /// The session's token, from the proxy's first frame.
    token: Option<String>,
    /// The proxy took the token Vosh sent, so the game kept your session.
    resumed: bool,
    /// How the proxy ended the link, once it did.
    closed: Option<Closed>,
    /// When the link opened, which the pings count from.
    began: Instant,
}

impl WsLink {
    /// Open the link at `url`, with the token of a session the proxy may
    /// still hold, and read the proxy's first frame, which names the
    /// session. A close there is the reason the link failed, as when the
    /// game is down.
    pub(crate) async fn open(
        url: &str,
        token: Option<&str>,
        tls: Arc<ClientConfig>,
    ) -> Result<Self, String> {
        let address = match token {
            Some(token) => format!("{url}?session={}", urlencoding::encode(token)),
            None => url.to_string(),
        };
        let (ws, _) = tokio_tungstenite::connect_async_tls_with_config(
            address.as_str(),
            None,
            true,
            Some(Connector::Rustls(tls)),
        )
        .await
        .map_err(|e| e.to_string())?;
        let mut link = Self {
            ws,
            gather: Gather::starting(vec![IAC, WILL, GMCP]),
            failed: None,
            token: None,
            resumed: false,
            closed: None,
            began: Instant::now(),
        };
        let first = match link.ws.next().await {
            Some(Ok(msg)) => msg,
            Some(Err(e)) => return Err(e.to_string()),
            None => return Err(Closed::Other(None).reason()),
        };
        let mut bytes = Vec::new();
        match inbound(first, &mut bytes) {
            Inbound::Session(named) => {
                link.resumed = token == Some(named.as_str());
                link.token = Some(named);
            }
            Inbound::Closed(closed) => return Err(closed.reason()),
            what => link.gather.add(bytes, what, Instant::now()),
        }
        Ok(link)
    }

    /// Read telnet bytes into `buf`. Ok(0) once the proxy ended the link.
    /// The waits are for the next frame and for the rest of a write of
    /// the game, and the bytes of a frame wait in the link, so a read the
    /// loop drops loses nothing.
    pub(crate) async fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        loop {
            if let Some(n) = self.gather.take(buf) {
                return Ok(n);
            }
            if let Some(e) = self.failed.take() {
                return Err(e);
            }
            if self.closed.is_some() {
                if self.gather.holds() {
                    self.gather.release();
                    continue;
                }
                return Ok(0);
            }
            let next = match self.gather.until {
                Some(until) => match tokio::time::timeout_at(until, self.ws.next()).await {
                    Ok(next) => next,
                    Err(_) => {
                        self.gather.release();
                        continue;
                    }
                },
                None => self.ws.next().await,
            };
            let msg = match next {
                Some(Ok(msg)) => msg,
                Some(Err(e)) if self.gather.holds() => {
                    // What waited still goes, packets of the character
                    // in play among it, before the session hears why.
                    self.gather.release();
                    self.failed = Some(io_error(e));
                    continue;
                }
                Some(Err(e)) => return Err(io_error(e)),
                None => {
                    self.closed = Some(Closed::Other(None));
                    continue;
                }
            };
            let mut bytes = Vec::new();
            match inbound(msg, &mut bytes) {
                Inbound::Session(token) => self.token = Some(token),
                Inbound::Closed(closed) => self.closed = Some(closed),
                what => self.gather.add(bytes, what, Instant::now()),
            }
        }
    }

    /// Write the telnet bytes `buf`, as frames, and send them.
    pub(crate) async fn write(&mut self, buf: &[u8], charset: Charset) -> std::io::Result<()> {
        let t = u64::try_from(self.began.elapsed().as_millis()).unwrap_or(u64::MAX);
        for frame in outbound(buf, charset, t) {
            self.ws.feed(frame).await.map_err(io_error)?;
        }
        self.flush().await
    }

    pub(crate) async fn flush(&mut self) -> std::io::Result<()> {
        self.ws.flush().await.map_err(io_error)
    }

    pub(crate) async fn close(&mut self) -> std::io::Result<()> {
        self.ws.close(None).await.map_err(io_error)
    }

    /// The socket under the link, for the kernel's round trip.
    pub(crate) fn tcp(&self) -> Option<&TcpStream> {
        #[allow(unreachable_patterns)]
        match self.ws.get_ref() {
            MaybeTlsStream::Plain(tcp) => Some(tcp),
            MaybeTlsStream::Rustls(tls) => Some(tls.get_ref().0),
            _ => None,
        }
    }

    /// The session's token.
    pub(crate) fn token(&self) -> Option<&str> {
        self.token.as_deref()
    }

    /// The proxy took the token Vosh sent, so the game kept the session.
    pub(crate) fn resumed(&self) -> bool {
        self.resumed
    }

    /// How the proxy ended the link, once it did.
    pub(crate) fn closed(&self) -> Option<&Closed> {
        self.closed.as_ref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tungstenite::protocol::frame::coding::CloseCode;
    use tungstenite::protocol::CloseFrame;

    fn telnet(msg: Message) -> (Vec<u8>, Inbound) {
        let mut out = Vec::new();
        let what = inbound(msg, &mut out);
        (out, what)
    }

    fn text(json: &str) -> Message {
        Message::text(json.to_string())
    }

    #[test]
    fn the_game_s_text_comes_with_each_0xff_doubled() {
        let (out, what) = telnet(Message::binary(b"caf\xe9 \xff!\r\n".to_vec()));
        assert_eq!(what, Inbound::Text);
        assert_eq!(out, b"caf\xe9 \xff\xff!\r\n");
    }

    #[test]
    fn a_package_becomes_its_gmcp_subnegotiation() {
        let (out, _) = telnet(text(r#"{"package":"Char.Vitals","data":{"hp":10}}"#));
        assert_eq!(
            out,
            [
                &[IAC, SB, GMCP][..],
                br#"Char.Vitals {"hp":10}"#,
                &[IAC, SE]
            ]
            .concat()
        );
    }

    #[test]
    fn the_proxy_s_own_packages_become_what_telnet_says() {
        assert_eq!(
            telnet(text(
                r#"{"package":"Proxy.Session","data":{"token":"ab12"}}"#
            )),
            (vec![], Inbound::Session("ab12".into()))
        );
        assert_eq!(
            telnet(text(r#"{"package":"Proxy.Echo","data":{"enabled":false}}"#)).0,
            [IAC, WILL, ECHO]
        );
        assert_eq!(
            telnet(text(r#"{"package":"Proxy.Echo","data":{"enabled":true}}"#)).0,
            [IAC, WONT, ECHO]
        );
        assert_eq!(
            telnet(text(r#"{"package":"Proxy.Pong","data":{"t":5}}"#)),
            (
                [&[IAC, SB, GMCP][..], b"Core.Ping", &[IAC, SE]].concat(),
                Inbound::Pong
            )
        );
        assert_eq!(
            telnet(text(r#"{"package":"Proxy.GA"}"#)),
            (vec![IAC, GA], Inbound::Ga)
        );
        assert_eq!(telnet(text("not json")), (vec![], Inbound::Packet));
    }

    /// Everything the reads can take now.
    fn ready(gather: &mut Gather) -> Vec<u8> {
        let mut out = Vec::new();
        let mut buf = [0u8; 7];
        while let Some(n) = gather.take(&mut buf) {
            out.extend_from_slice(&buf[..n]);
        }
        out
    }

    fn vitals() -> Vec<u8> {
        [
            &[IAC, SB, GMCP][..],
            br#"Char.Vitals {"hp":10}"#,
            &[IAC, SE],
        ]
        .concat()
    }

    /// The reply, the empty line under it, the prompt packets and a
    /// prompt that ends in a line end come in four frames and go out as
    /// one read at the GA, as a socket gives them.
    #[test]
    fn the_frames_of_one_write_go_out_together_at_the_ga() {
        let now = Instant::now();
        let mut gather = Gather::default();
        gather.add(b"[Exits: south]\n\r".to_vec(), Inbound::Text, now);
        gather.add(b"\n\r".to_vec(), Inbound::Text, now);
        gather.add(vitals(), Inbound::Packet, now);
        gather.add(b"<1020hp>\n\r".to_vec(), Inbound::Text, now);
        assert_eq!(ready(&mut gather), b"");
        assert_eq!(gather.until, Some(now + HOLD));
        gather.add(vec![IAC, GA], Inbound::Ga, now);
        assert_eq!(
            ready(&mut gather),
            [
                &b"[Exits: south]\n\r\n\r"[..],
                &vitals(),
                b"<1020hp>\n\r",
                &[IAC, GA]
            ]
            .concat()
        );
        assert!(!gather.holds() && gather.until.is_none());
    }

    #[test]
    fn text_that_ends_elsewhere_goes_at_once_with_what_waited() {
        let now = Instant::now();
        let mut gather = Gather::default();
        gather.add(b"Password: ".to_vec(), Inbound::Text, now);
        assert_eq!(ready(&mut gather), b"Password: ");
        gather.add(b"Huh?\n\r".to_vec(), Inbound::Text, now);
        gather.add(b"<1020hp> ".to_vec(), Inbound::Text, now);
        assert_eq!(ready(&mut gather), b"Huh?\n\r<1020hp> ");
        assert!(gather.until.is_none());
    }

    #[test]
    fn packets_with_nothing_waiting_and_pongs_go_at_once() {
        let now = Instant::now();
        let mut gather = Gather::default();
        gather.add(vitals(), Inbound::Packet, now);
        assert_eq!(ready(&mut gather), vitals());
        gather.add(b"Huh?\n\r".to_vec(), Inbound::Text, now);
        let pong = [&[IAC, SB, GMCP][..], b"Core.Ping", &[IAC, SE]].concat();
        gather.add(pong.clone(), Inbound::Pong, now);
        assert_eq!(ready(&mut gather), pong);
        assert!(gather.holds());
    }

    /// With no GA, what waits goes when the first frame that waited has
    /// waited HOLD, however many came after it.
    #[test]
    fn what_waits_goes_when_its_time_passes() {
        let now = Instant::now();
        let later = now + Duration::from_millis(3);
        let mut gather = Gather::default();
        gather.add(b"You sleep.\n\r".to_vec(), Inbound::Text, now);
        gather.add(b"You dream.\n\r".to_vec(), Inbound::Text, later);
        assert_eq!(gather.until, Some(now + HOLD));
        gather.release();
        assert_eq!(ready(&mut gather), b"You sleep.\n\rYou dream.\n\r");
        assert!(!gather.holds() && gather.until.is_none());
    }

    #[test]
    fn line_ends_count_with_the_color_codes_around_them() {
        assert_eq!(line_ends_at_end(b"text\x1b[0m\n\r\x1b[1;37m"), 13);
        assert_eq!(line_ends_at_end(b"text\x1b[0m"), 0);
        assert_eq!(line_ends_at_end(b"text"), 0);
        assert_eq!(line_ends_at_end(b"\n\r"), 2);
        assert_eq!(line_ends_at_end(b"farm\n\r"), 2);
        assert_eq!(line_ends_at_end(b""), 0);
    }

    #[test]
    fn a_close_names_why() {
        let close = |code: u16| {
            Message::Close(Some(CloseFrame {
                code: CloseCode::from(code),
                reason: "".into(),
            }))
        };
        assert_eq!(telnet(close(4001)).1, Inbound::Closed(Closed::Taken));
        assert_eq!(telnet(close(1000)).1, Inbound::Closed(Closed::Ended));
        assert_eq!(telnet(close(1011)).1, Inbound::Closed(Closed::Down));
        assert_eq!(
            telnet(close(1001)).1,
            Inbound::Closed(Closed::Other(Some(1001)))
        );
        assert_eq!(
            telnet(Message::Close(None)).1,
            Inbound::Closed(Closed::Other(None))
        );
        assert!(Closed::Taken.ends_session() && Closed::Ended.ends_session());
        assert!(!Closed::Down.ends_session());
    }

    #[test]
    fn each_line_goes_as_a_text_frame_and_an_empty_one_as_enter() {
        assert_eq!(
            outbound(b"look\r\nkick orla\r\n\r\n", Charset::default(), 0),
            [
                Message::text("look"),
                Message::text("kick orla"),
                Message::text("")
            ]
        );
        assert_eq!(
            outbound("say caf\u{e9}\n".as_bytes(), Charset::default(), 0),
            [Message::text("say caf\u{e9}")]
        );
    }

    #[test]
    fn gmcp_goes_raw_and_a_ping_goes_as_the_proxy_s() {
        let hello = [
            &[IAC, SB, GMCP][..],
            br#"Core.Hello {"client":"Vosh"}"#,
            &[IAC, SE],
        ]
        .concat();
        assert_eq!(
            outbound(&hello, Charset::default(), 0),
            [Message::binary(hello.clone())]
        );
        let ping = [&[IAC, SB, GMCP][..], b"Core.Ping 120", &[IAC, SE]].concat();
        assert_eq!(
            outbound(&ping, Charset::default(), 4321),
            [Message::text("\0ping 4321")]
        );
    }

    #[test]
    fn option_talk_and_the_window_size_go_nowhere() {
        let talk = [
            &[IAC, DO, 25, IAC, WILL, 31, IAC, DONT, ECHO][..],
            &[IAC, SB, 31, 0, 120, 0, 40, IAC, SE],
            &[IAC, 249],
        ]
        .concat();
        assert_eq!(
            outbound(&talk, Charset::default(), 0),
            Vec::<Message>::new()
        );
    }

    #[test]
    fn a_part_line_goes_raw_before_the_gmcp_after_it() {
        let buf = [&b"abc"[..], &[IAC, SB, GMCP], b"Core.Hello {}", &[IAC, SE]].concat();
        let frames = outbound(&buf, Charset::default(), 0);
        assert_eq!(frames[0], Message::binary(b"abc".to_vec()));
        assert_eq!(frames.len(), 2);
    }

    #[test]
    fn a_line_too_long_for_one_frame_goes_raw_in_pieces() {
        let long = vec![b'a'; FRAME_MAX + 10];
        let mut buf = long.clone();
        buf.extend_from_slice(b"\r\n");
        let frames = outbound(&buf, Charset::default(), 0);
        let mut raw = long;
        raw.extend_from_slice(b"\r\n");
        assert_eq!(
            frames,
            [
                Message::binary(raw[..FRAME_MAX].to_vec()),
                Message::binary(raw[FRAME_MAX..].to_vec())
            ]
        );
    }
}
