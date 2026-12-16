//! The Lua that Vosh runs, described for your editor. `types/vosh.d.lua`
//! holds it in the annotations the Lua language server reads, and the
//! app writes it to the types folder at each launch. The tests here keep
//! it in step with the functions the engine registers.

/// The type file the app writes to the types folder.
pub const EDITOR_TYPES: &str = include_str!("../types/vosh.d.lua");

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::EDITOR_TYPES;
    use crate::{Action, Owner, ScriptEngine, ScriptOutcome};

    /// The names `function <prefix><name>(` declares in the type file.
    fn declared(prefix: &str) -> BTreeSet<String> {
        EDITOR_TYPES
            .lines()
            .filter_map(|line| line.strip_prefix("function "))
            .filter_map(|rest| rest.strip_prefix(prefix))
            .filter_map(|rest| rest.split_once('('))
            .map(|(name, _)| name.to_string())
            .collect()
    }

    fn echoed(outcome: &ScriptOutcome) -> BTreeSet<String> {
        assert!(!outcome.failed, "{:?}", outcome.actions);
        outcome
            .actions
            .iter()
            .filter_map(|a| match a {
                Action::Echo(text) => Some(text.clone()),
                _ => None,
            })
            .collect()
    }

    /// Echo the name of each function in the table `table`.
    fn functions_of(table: &str) -> String {
        format!("for k, v in pairs({table}) do if type(v) == 'function' then mud.echo(k) end end")
    }

    #[test]
    fn the_types_name_every_function_of_mud_json_and_regex_and_no_other() {
        for table in ["mud", "json", "regex"] {
            let mut e = ScriptEngine::new().unwrap();
            let out = e.eval(&functions_of(table), "types");
            assert_eq!(
                echoed(&out),
                declared(&format!("{table}.")),
                "vosh.d.lua and the {table} table differ"
            );
        }
    }

    #[test]
    fn the_types_name_every_method_of_a_pane() {
        let mut e = ScriptEngine::new().unwrap();
        let code = format!("local p = mud.pane('t', 'T') {}", functions_of("p"));
        let out = e.load_script(Owner::Plugin("types".into()), "@types/main.lua", &code);
        assert_eq!(echoed(&out), declared("Pane:"));
    }

    #[test]
    fn the_types_are_a_meta_file_that_says_vosh_never_runs_it() {
        assert!(EDITOR_TYPES.starts_with("---@meta vosh\n"));
        assert!(EDITOR_TYPES.contains("Vosh never runs it."));
    }
}
