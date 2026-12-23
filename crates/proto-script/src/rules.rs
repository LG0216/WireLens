use proto_modbus::append_crc16;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchMode {
    HexPrefix,
    HexContains,
    AnyRx,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoReplyRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub match_mode: MatchMode,
    /// Hex pattern such as "01 03 00 00" (ignored for AnyRx)
    pub match_hex: String,
    /// Reply payload in hex
    pub reply_hex: String,
    /// Automatically append Modbus CRC-16 to reply payload
    pub append_crc16: bool,
    pub hit_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuleMatchResult {
    pub rule_id: String,
    pub rule_name: String,
    pub reply_bytes: Vec<u8>,
}

pub fn parse_hex_loose(hex: &str) -> Option<Vec<u8>> {
    let cleaned: String = hex.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.is_empty() || cleaned.len() % 2 != 0 {
        return None;
    }
    (0..cleaned.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&cleaned[i..i + 2], 16).ok())
        .collect()
}

fn contains_subslice(haystack: &[u8], needle: &[u8]) -> bool {
    if needle.is_empty() {
        return true;
    }
    haystack.windows(needle.len()).any(|w| w == needle)
}

/// Evaluates all enabled rules against an incoming frame.
/// Increments `hit_count` on matching rules and returns synthesized reply payloads.
pub fn evaluate_rules(rules: &mut [AutoReplyRule], incoming: &[u8]) -> Vec<RuleMatchResult> {
    let mut matches = Vec::new();
    for rule in rules.iter_mut() {
        if !rule.enabled {
            continue;
        }
        let matched = match rule.match_mode {
            MatchMode::AnyRx => !incoming.is_empty(),
            MatchMode::HexPrefix => parse_hex_loose(&rule.match_hex)
                .map(|pat| incoming.starts_with(&pat))
                .unwrap_or(false),
            MatchMode::HexContains => parse_hex_loose(&rule.match_hex)
                .map(|pat| contains_subslice(incoming, &pat))
                .unwrap_or(false),
        };

        if matched {
            if let Some(mut reply) = parse_hex_loose(&rule.reply_hex) {
                if rule.append_crc16 {
                    append_crc16(&mut reply);
                }
                rule.hit_count += 1;
                matches.push(RuleMatchResult {
                    rule_id: rule.id.clone(),
                    rule_name: rule.name.clone(),
                    reply_bytes: reply,
                });
            }
        }
    }
    matches
}

#[cfg(test)]
mod tests {
    use super::*;
    use proto_modbus::verify_crc16;

    #[test]
    fn prefix_rule_triggers_and_appends_crc() {
        let mut rules = vec![AutoReplyRule {
            id: "r1".into(),
            name: "Ping ACK".into(),
            enabled: true,
            match_mode: MatchMode::HexPrefix,
            match_hex: "AA 55".into(),
            reply_hex: "01 06 00 01 00 01".into(),
            append_crc16: true,
            hit_count: 0,
        }];

        let res = evaluate_rules(&mut rules, &[0xAA, 0x55, 0x01, 0x02]);
        assert_eq!(res.len(), 1);
        assert_eq!(rules[0].hit_count, 1);
        assert!(verify_crc16(&res[0].reply_bytes));

        let no_match = evaluate_rules(&mut rules, &[0x01, 0x03]);
        assert!(no_match.is_empty());
    }
}
