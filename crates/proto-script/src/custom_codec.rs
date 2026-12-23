use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CustomFieldType {
    U8,
    I8,
    U16Be,
    U16Le,
    I16Be,
    I16Le,
    U32Be,
    U32Le,
    F32Be,
    F32Le,
    Hex,
    Ascii,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomFieldDef {
    pub name: String,
    pub offset: usize,
    /// Used for Hex/Ascii types; fixed-size numeric types infer their byte width
    pub length: usize,
    pub field_type: CustomFieldType,
    pub scale: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomFrameSchema {
    pub name: String,
    pub fields: Vec<CustomFieldDef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedCustomField {
    pub name: String,
    pub offset: usize,
    pub length: usize,
    pub raw_hex: String,
    pub formatted_value: String,
    pub numeric_value: Option<f64>,
    pub out_of_bounds: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomFrameResult {
    pub schema_name: String,
    pub frame_len: usize,
    pub fields: Vec<DecodedCustomField>,
}

fn to_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(" ")
}

fn field_byte_len(def: &CustomFieldDef) -> usize {
    match def.field_type {
        CustomFieldType::U8 | CustomFieldType::I8 => 1,
        CustomFieldType::U16Be
        | CustomFieldType::U16Le
        | CustomFieldType::I16Be
        | CustomFieldType::I16Le => 2,
        CustomFieldType::U32Be
        | CustomFieldType::U32Le
        | CustomFieldType::F32Be
        | CustomFieldType::F32Le => 4,
        CustomFieldType::Hex | CustomFieldType::Ascii => def.length.max(1),
    }
}

pub fn decode_custom_frame(bytes: &[u8], schema: &CustomFrameSchema) -> CustomFrameResult {
    let mut fields = Vec::with_capacity(schema.fields.len());

    for def in &schema.fields {
        let len = field_byte_len(def);
        if def.offset + len > bytes.len() {
            fields.push(DecodedCustomField {
                name: def.name.clone(),
                offset: def.offset,
                length: len,
                raw_hex: String::new(),
                formatted_value: format!("Out of bounds (need {}B, have {}B)", def.offset + len, bytes.len()),
                numeric_value: None,
                out_of_bounds: true,
            });
            continue;
        }

        let slice = &bytes[def.offset..def.offset + len];
        let raw_hex = to_hex(slice);
        let scale = if def.scale == 0.0 { 1.0 } else { def.scale };

        let (numeric, formatted) = match def.field_type {
            CustomFieldType::U8 => {
                let v = slice[0] as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::I8 => {
                let v = (slice[0] as i8) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::U16Be => {
                let v = u16::from_be_bytes([slice[0], slice[1]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::U16Le => {
                let v = u16::from_le_bytes([slice[0], slice[1]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::I16Be => {
                let v = i16::from_be_bytes([slice[0], slice[1]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::I16Le => {
                let v = i16::from_le_bytes([slice[0], slice[1]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::U32Be => {
                let v = u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::U32Le => {
                let v = u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::F32Be => {
                let v = f32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::F32Le => {
                let v = f32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]) as f64 * scale;
                (Some(v), format_num(v, &def.unit))
            }
            CustomFieldType::Hex => (None, format!("0x{}", raw_hex.replace(' ', ""))),
            CustomFieldType::Ascii => {
                let s: String = slice
                    .iter()
                    .map(|&b| if (32..=126).contains(&b) { b as char } else { '.' })
                    .collect();
                (None, s)
            }
        };

        fields.push(DecodedCustomField {
            name: def.name.clone(),
            offset: def.offset,
            length: len,
            raw_hex,
            formatted_value: formatted,
            numeric_value: numeric,
            out_of_bounds: false,
        });
    }

    CustomFrameResult {
        schema_name: schema.name.clone(),
        frame_len: bytes.len(),
        fields,
    }
}

fn format_num(v: f64, unit: &str) -> String {
    let base = if (v.fract()).abs() < 1e-6 {
        format!("{:.0}", v)
    } else {
        format!("{:.3}", v)
    };
    if unit.is_empty() {
        base
    } else {
        format!("{} {}", base, unit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_custom_sensor_packet_with_scaling() {
        // Header AA 55, Temp=255 (x0.1 = 25.5 C), Voltage=24.5f32 BE
        let mut frame = vec![0xAA, 0x55, 0x00, 0xFF];
        frame.extend_from_slice(&24.5_f32.to_be_bytes());

        let schema = CustomFrameSchema {
            name: "SensorPacket".into(),
            fields: vec![
                CustomFieldDef {
                    name: "Header".into(),
                    offset: 0,
                    length: 2,
                    field_type: CustomFieldType::Hex,
                    scale: 1.0,
                    unit: "".into(),
                },
                CustomFieldDef {
                    name: "Temp".into(),
                    offset: 2,
                    length: 2,
                    field_type: CustomFieldType::I16Be,
                    scale: 0.1,
                    unit: "°C".into(),
                },
                CustomFieldDef {
                    name: "Voltage".into(),
                    offset: 4,
                    length: 4,
                    field_type: CustomFieldType::F32Be,
                    scale: 1.0,
                    unit: "V".into(),
                },
            ],
        };

        let res = decode_custom_frame(&frame, &schema);
        assert_eq!(res.fields.len(), 3);
        assert!((res.fields[1].numeric_value.unwrap() - 25.5).abs() < 1e-5);
        assert!((res.fields[2].numeric_value.unwrap() - 24.5).abs() < 1e-5);
    }
}
