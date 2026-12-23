pub mod custom_codec;
pub mod rules;

pub use custom_codec::{
    decode_custom_frame, CustomFieldDef, CustomFieldType, CustomFrameResult, CustomFrameSchema,
    DecodedCustomField,
};
pub use rules::{evaluate_rules, AutoReplyRule, MatchMode, RuleMatchResult};
