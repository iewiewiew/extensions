//! 流式 PNG：把逐片送来的位图行直接写进一张 PNG。
//!
//! 页面每次只画一小段，以限制单次 WASM 调用的编解码量，
//! 所以编码器把 IHDR 一次写死总高，之后每片只追加 IDAT 的行，内存里始终只有一片位图
//! 加已经产出的压缩数据。

use std::io::Write;

const SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
/// 导出的底色；带 alpha 的像素按它合成，保证 PNG 不透明。
const BG: [u8; 3] = [255, 253, 248];

/// 一块正在拼装的 PNG。
pub struct Stream {
    out: Vec<u8>,
    z: flate2::write::ZlibEncoder<Vec<u8>>,
    width: u32,
    height: u32,
    rows: u32,
}

impl Stream {
    /// `height` 是整张长图的总高（设备像素），由页面排版后上报。
    pub fn new(width: u32, height: u32) -> Stream {
        let mut out = SIGNATURE.to_vec();
        write_chunk(&mut out, b"IHDR", &header(width, height, 2));
        Stream {
            out,
            z: flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast()),
            width,
            height,
            rows: 0,
        }
    }

    // 返回已写入的像素行数。
    pub fn rows(&self) -> u32 {
        self.rows
    }

    /// 追加若干行 RGB（每行 `width * 3` 字节），过滤器一律用 0（None）。
    pub fn push_rgb(&mut self, rgb: &[u8]) -> Result<(), String> {
        let stride = self.width as usize * 3;
        if stride == 0 || rgb.len() % stride != 0 {
            return Err(format!("位图行长度 {} 不是 {} 的整数倍", rgb.len(), stride));
        }
        let rows = (rgb.len() / stride) as u32;
        if self.rows + rows > self.height {
            return Err("片高超出整张长图的预算".into());
        }
        for chunk in rgb.chunks(stride) {
            self.z.write_all(&[0u8]).map_err(|e| e.to_string())?;
            self.z.write_all(chunk).map_err(|e| e.to_string())?;
        }
        self.rows += rows;
        Ok(())
    }

    /// 收尾：写 IDAT（整条 zlib 流可以放在一个块里）与 IEND。
    pub fn finish(mut self) -> Result<Vec<u8>, String> {
        if self.rows != self.height {
            return Err(format!("行数 {} 与总高 {} 不符", self.rows, self.height));
        }
        let data = self.z.finish().map_err(|e| e.to_string())?;
        write_chunk(&mut self.out, b"IDAT", &data);
        write_chunk(&mut self.out, b"IEND", &[]);
        Ok(self.out)
    }
}

// 构建 PNG 图像头。
fn header(width: u32, height: u32, color: u8) -> [u8; 13] {
    let mut header = [0; 13];
    header[..4].copy_from_slice(&width.to_be_bytes());
    header[4..8].copy_from_slice(&height.to_be_bytes());
    header[8] = 8;
    header[9] = color;
    header
}

// PNG 块的校验值覆盖类型和数据字段。
fn write_chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    let start = out.len();
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    out.extend_from_slice(&crc32(&out[start..]).to_be_bytes());
}

/// 解一片页面送来的 PNG（canvas 的 `toDataURL`，RGBA8），换成 RGB 行。
pub fn decode_rgb(bytes: &[u8]) -> Result<(u32, u32, Vec<u8>), String> {
    if bytes.len() < 8 || bytes[..8] != SIGNATURE {
        return Err("不是 PNG".into());
    }
    let mut pos = 8;
    let mut width = 0u32;
    let mut height = 0u32;
    let mut depth = 0u8;
    let mut color = 0u8;
    let mut idat: Vec<u8> = Vec::new();
    while pos + 8 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]]) as usize;
        let kind = &bytes[pos + 4..pos + 8];
        let end = pos + 8 + len;
        if end > bytes.len() {
            return Err("PNG 块长度越界".into());
        }
        let data = &bytes[pos + 8..end];
        match kind {
            b"IHDR" => {
                if len < 13 {
                    return Err("IHDR 太短".into());
                }
                width = u32::from_be_bytes([data[0], data[1], data[2], data[3]]);
                height = u32::from_be_bytes([data[4], data[5], data[6], data[7]]);
                depth = data[8];
                color = data[9];
                if data[12] != 0 {
                    return Err("不支持交错 PNG".into());
                }
            }
            b"IDAT" => idat.extend_from_slice(data),
            b"IEND" => break,
            _ => {}
        }
        pos = end + 4; // 跳过 CRC
    }
    if depth != 8 {
        return Err(format!("只支持 8 位 PNG（当前 {depth}）"));
    }
    let channels: usize = match color {
        2 => 3,
        6 => 4,
        4 => 2,
        0 => 1,
        other => return Err(format!("不支持的 PNG 颜色类型 {other}")),
    };
    if width == 0 || height == 0 {
        return Err("PNG 尺寸为 0".into());
    }
    let stride = width as usize * channels;
    let mut raw = Vec::with_capacity(stride * height as usize + height as usize);
    {
        let mut decoder = flate2::read::ZlibDecoder::new(&idat[..]);
        std::io::Read::read_to_end(&mut decoder, &mut raw).map_err(|e| e.to_string())?;
    }
    if raw.len() < (stride + 1) * height as usize {
        return Err(format!("PNG 数据不完整：{} 字节", raw.len()));
    }
    let mut pixels = vec![0u8; stride * height as usize];
    let mut prev = vec![0u8; stride];
    for y in 0..height as usize {
        let at = y * (stride + 1);
        let filter = raw[at];
        let line = &raw[at + 1..at + 1 + stride];
        let out = &mut pixels[y * stride..(y + 1) * stride];
        out.copy_from_slice(line);
        unfilter(filter, channels, &prev, out);
        prev.copy_from_slice(out);
    }
    let mut rgb = vec![0u8; width as usize * height as usize * 3];
    for i in 0..width as usize * height as usize {
        let s = i * channels;
        let d = i * 3;
        match channels {
            4 => {
                let a = pixels[s + 3] as u32;
                for c in 0..3 {
                    rgb[d + c] = blend(pixels[s + c], a, BG[c]);
                }
            }
            3 => {
                rgb[d..d + 3].copy_from_slice(&pixels[s..s + 3]);
            }
            2 => {
                let alpha = pixels[s + 1] as u32;
                for c in 0..3 {
                    rgb[d + c] = blend(pixels[s], alpha, BG[c]);
                }
            }
            _ => {
                let gray = pixels[s];
                for c in 0..3 {
                    rgb[d + c] = gray;
                }
            }
        }
    }
    Ok((width, height, rgb))
}

// 将透明像素与导出底色混合。
fn blend(v: u8, alpha: u32, bg: u8) -> u8 {
    ((v as u32 * alpha + bg as u32 * (255 - alpha) + 127) / 255) as u8
}

/// PNG 反滤波：`out` 原地变成像素行，`prev` 是上一行（原始行，非滤波后）。
fn unfilter(filter: u8, bpp: usize, prev: &[u8], out: &mut [u8]) {
    // 就地反滤波：out[i - bpp] 已是本行重建后的像素，prev 是上一行的原始像素。
    for i in 0..out.len() {
        let a = if i >= bpp { out[i - bpp] } else { 0 };
        let b = prev[i];
        let c = if i >= bpp { prev[i - bpp] } else { 0 };
        let v = match filter {
            0 => 0,
            1 => a,
            2 => b,
            3 => ((a as u16 + b as u16) / 2) as u8,
            4 => paeth(a, b, c),
            _ => 0,
        };
        out[i] = out[i].wrapping_add(v);
    }
}

// 选择最接近预测值的相邻像素。
fn paeth(a: u8, b: u8, c: u8) -> u8 {
    let p = a as i32 + b as i32 - c as i32;
    let pa = (p - a as i32).abs();
    let pb = (p - b as i32).abs();
    let pc = (p - c as i32).abs();
    if pa <= pb && pa <= pc {
        a
    } else if pb <= pc {
        b
    } else {
        c
    }
}

const CRC_TABLE: [u32; 256] = {
    let mut table = [0u32; 256];
    let mut n = 0usize;
    while n < 256 {
        let mut c = n as u32;
        let mut k = 0;
        while k < 8 {
            c = if c & 1 == 1 { 0xedb8_8320 ^ (c >> 1) } else { c >> 1 };
            k += 1;
        }
        table[n] = c;
        n += 1;
    }
    table
};

// 计算 PNG 块校验值。
fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in data {
        crc = CRC_TABLE[((crc ^ b as u32) & 0xff) as usize] ^ (crc >> 8);
    }
    crc ^ 0xffff_ffff
}

#[cfg(test)]
mod tests {
    use super::*;

    // 用已知结果验证 CRC。
    #[test]
    fn crc_matches_reference() {
        assert_eq!(crc32(b"123456789"), 0xcbf4_3926);
    }

    // 验证 PNG 编解码往返一致。
    #[test]
    fn encode_then_decode_roundtrip() {
        let mut stream = Stream::new(2, 2);
        // 2×2：红、绿 / 蓝、白
        let rows = [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255];
        stream.push_rgb(&rows).unwrap();
        let png = stream.finish().unwrap();
        let (w, h, rgb) = decode_rgb(&png).unwrap();
        assert_eq!((w, h), (2, 2));
        assert_eq!(&rgb[..12], &rows[..12]);
    }

    // 验证过滤行还原和透明度合成。
    #[test]
    fn decodes_filtered_rgba_rows() {
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
        // 每行先写滤波编号，再写两个像素的 RGBA 残差。
        z.write_all(&[
            0, 10, 20, 30, 255, 0, 0, 0, 0,
            1, 30, 40, 50, 255, 226, 216, 206, 1,
            2, 0, 0, 0, 0, 0, 0, 0, 0,
            3, 15, 20, 25, 128, 241, 236, 231, 129,
            4, 0, 0, 0, 0, 0, 0, 0, 0,
        ]).unwrap();
        let mut png = SIGNATURE.to_vec();
        write_chunk(&mut png, b"IHDR", &header(2, 5, 6));
        write_chunk(&mut png, b"IDAT", &z.finish().unwrap());
        write_chunk(&mut png, b"IEND", &[]);
        let (width, height, rgb) = decode_rgb(&png).unwrap();
        assert_eq!((width, height), (2, 5));
        assert_eq!(rgb, [
            10, 20, 30, BG[0], BG[1], BG[2],
            30, 40, 50, BG[0], BG[1], BG[2],
            30, 40, 50, BG[0], BG[1], BG[2],
            30, 40, 50, BG[0], BG[1], BG[2],
            30, 40, 50, BG[0], BG[1], BG[2],
        ]);
    }

    // 验证行数与目标高度必须一致。
    #[test]
    fn rows_must_match_height() {
        let mut stream = Stream::new(2, 3);
        let rows = [0u8; 12];
        stream.push_rgb(&rows).unwrap();
        assert!(stream.finish().is_err());
    }
}
