//! Splits a command line into the commands it holds.

/// Split on `;` and on newlines, treating `\;` as a literal `;`. Returns
/// the pieces with the escape removed. Callers skip the empty ones.
/// A trigger's Send template splits the same way, so `get 1.;wield 1.`
/// fires alike typed or sent. In a piece that is a `#` command, braces
/// hold what is in them, as in `TinTin`, so `#loop 3 {kick;bash}` stays
/// one piece and keeps its `;`, its new lines and its escapes for the
/// command to run. Braces nest, and `\{` and `\}` count as text. Text
/// for the game keeps its braces and splits as before.
pub(crate) fn split_commands(input: &str) -> Vec<String> {
    split(input, false)
}

/// Split `input` as [`split_commands`] does, but keep every escape, so
/// each piece is the line you would type for it and reads its escapes
/// when it runs. `#loop` runs its commands this way.
pub fn split_typed(input: &str) -> Vec<String> {
    split(input, true)
}

fn split(input: &str, keep_escapes: bool) -> Vec<String> {
    const SEPARATOR: char = ';';
    let mut out = Vec::new();
    let mut current = String::new();
    // How deep in braces the `#` command of this piece is.
    let mut depth = 0usize;
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        let slash = current.trim_start().starts_with('#');
        if ch == '\\' && slash {
            // In braces, or before a brace, the escape stays for the
            // command, which reads it again when it runs.
            if let Some(&next) = chars.peek() {
                if depth > 0 || next == '{' || next == '}' {
                    current.push(ch);
                    current.push(next);
                    chars.next();
                    continue;
                }
            }
        }
        if slash && depth > 0 && ch != '\r' {
            match ch {
                '{' => depth += 1,
                '}' => depth -= 1,
                _ => {}
            }
            current.push(ch);
            continue;
        }
        if slash && ch == '{' {
            depth = 1;
            current.push(ch);
            continue;
        }
        if ch == '\\' {
            if let Some(&next) = chars.peek() {
                if keep_escapes {
                    current.push(ch);
                    current.push(next);
                    chars.next();
                    continue;
                }
                if next == SEPARATOR || next == '\\' || next == '\n' {
                    current.push(next);
                    chars.next();
                    continue;
                }
            }
            current.push(ch);
            continue;
        }
        // Newlines split commands the same way `;` does — lets aliases
        // authored in the multi-line code editor read one command per
        // line without the user needing to thread semicolons. Carriage
        // returns are dropped (no separate command) so Windows-style
        // input does not produce a stray blank command.
        if ch == '\r' {
            continue;
        }
        if ch == SEPARATOR || ch == '\n' {
            out.push(std::mem::take(&mut current));
            continue;
        }
        current.push(ch);
    }
    out.push(current);
    out
}

#[cfg(test)]
mod tests {
    use super::{split_commands, split_typed};

    #[test]
    fn a_typed_split_keeps_its_escapes() {
        assert_eq!(
            split_typed("#echo hi;say a\\;b;#2 {kick;bash}"),
            ["#echo hi", "say a\\;b", "#2 {kick;bash}"]
        );
    }

    #[test]
    fn braces_hold_the_commands_of_a_slash_command() {
        assert_eq!(
            split_commands("look;#loop 3 {kick;bash};smile"),
            ["look", "#loop 3 {kick;bash}", "smile"]
        );
        // Braces nest, and new lines stay in them.
        assert_eq!(
            split_commands("#loop 2 {#delay 5 {stand;rest}\nlook}"),
            ["#loop 2 {#delay 5 {stand;rest}\nlook}"]
        );
        // The command reads its escapes again when it runs.
        assert_eq!(
            split_commands("#loop 2 {say a\\;b};look"),
            ["#loop 2 {say a\\;b}", "look"]
        );
        // A brace pair that closes frees the ; after it.
        assert_eq!(
            split_commands("#echo {red}hit;kick"),
            ["#echo {red}hit", "kick"]
        );
        assert_eq!(split_commands("#echo \\{;kick"), ["#echo \\{", "kick"]);
    }

    #[test]
    fn text_for_the_game_splits_through_braces() {
        assert_eq!(split_commands("say {a;b}"), ["say {a", "b}"]);
        assert_eq!(split_commands("get 1.;wield 1."), ["get 1.", "wield 1."]);
        assert_eq!(split_commands("say a\\;b"), ["say a;b"]);
    }
}
