use image::{imageops::FilterType, DynamicImage};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

pub fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub fn rgba_key(im: &DynamicImage) -> String {
    format!("{}x{}:{}", im.width(), im.height(), hash(&im.to_rgba8()))
}

// Legacy canvas sampling, assuming the same decoded sRGB RGBA bytes.
pub fn pixel_key(im: &DynamicImage) -> String {
    let im = im.to_rgba8();
    let (w, h) = im.dimensions();
    let mut sha = Sha256::new();
    for y in 0..96 {
        for x in 0..96 {
            sha.update(im.get_pixel((2 * x + 1) * w / 192, (2 * y + 1) * h / 192).0);
        }
    }
    format!("{w}x{h}:{sha:x}", sha = sha.finalize())
}

pub struct Signature {
    aspect: f64,
    grid: Vec<u8>,
}
impl Signature {
    pub fn from_image(im: &DynamicImage) -> Self {
        Self {
            aspect: im.width() as f64 / im.height() as f64,
            grid: image::imageops::resize(&im.to_luma8(), 96, 192, FilterType::Triangle).into_raw(),
        }
    }
    fn distance(&self, other: &Self) -> f64 {
        if (self.aspect / other.aspect - 1.).abs() > 0.015 {
            return f64::INFINITY;
        }
        // A largely identical background can conceal a changed text row.
        for (row, other_row) in self.grid.chunks(12).zip(other.grid.chunks(12)) {
            let diff: usize = row
                .iter()
                .zip(other_row)
                .map(|(a, b)| a.abs_diff(*b) as usize)
                .sum();
            if diff > 2 * row.len() {
                return f64::INFINITY;
            }
        }
        self.grid
            .iter()
            .zip(&other.grid)
            .map(|(a, b)| a.abs_diff(*b) as u32)
            .sum::<u32>() as f64
            / self.grid.len() as f64
    }
}

#[derive(Debug, PartialEq)]
pub enum Match<'a> {
    Exact(&'a str),
    Review(&'a str),
    Ambiguous,
    Unknown,
}
#[derive(Default)]
pub struct Index {
    profiles: BTreeMap<String, Option<String>>,
    refs: BTreeMap<String, Signature>,
    full: BTreeMap<String, String>,
}
impl Index {
    pub fn load_pixels(&mut self, entries: BTreeMap<String, String>) {
        self.full = entries
            .into_iter()
            .filter(|(_, id)| self.profiles.contains_key(id))
            .collect();
    }
    pub fn register(&mut self, id: String, pixel: Option<String>) {
        self.refs.remove(&id);
        self.profiles.insert(id, pixel);
    }
    pub fn add_reference(&mut self, bytes: &[u8]) -> Result<(), String> {
        let id = hash(bytes);
        if !self.profiles.contains_key(&id) {
            return Err("Unregistered reference".into());
        }
        let im = image::load_from_memory(bytes).map_err(|e| e.to_string())?;
        self.refs.insert(id, Signature::from_image(&im));
        Ok(())
    }
    pub fn write_grid(&self, mut output: impl std::io::Write) -> std::io::Result<()> {
        output.write_all(b"PTGRID01")?;
        for (id, s) in &self.refs {
            output.write_all(id.as_bytes())?;
            output.write_all(&s.aspect.to_le_bytes())?;
            output.write_all(&s.grid)?;
        }
        Ok(())
    }
    pub fn load_grid(&mut self, input: &[u8]) -> Result<usize, &'static str> {
        const LEN: usize = 72 + 96 * 192;
        let rows = input.strip_prefix(b"PTGRID01").ok_or("unsupported grid")?;
        if rows.len() % LEN != 0 {
            return Err("truncated grid");
        }
        let mut refs = BTreeMap::new();
        for row in rows.chunks_exact(LEN) {
            let key = std::str::from_utf8(&row[..64]).map_err(|_| "invalid key")?;
            if !self.profiles.contains_key(key) {
                continue;
            }
            let aspect = f64::from_le_bytes(row[64..72].try_into().unwrap());
            if !aspect.is_finite() || aspect <= 0.0 {
                return Err("invalid aspect");
            }
            refs.insert(
                key.to_owned(),
                Signature {
                    aspect,
                    grid: row[72..].to_vec(),
                },
            );
        }
        self.refs = refs;
        Ok(self.refs.len())
    }
    pub fn lookup(&self, bytes: &[u8]) -> image::ImageResult<Match<'_>> {
        if let Some((k, _)) = self.profiles.get_key_value(&hash(bytes)) {
            return Ok(Match::Exact(k));
        }
        let im = image::load_from_memory(bytes)?;
        if !self.full.is_empty() {
            if let Some(id) = self.full.get(&rgba_key(&im)) {
                return Ok(Match::Exact(id));
            }
        }
        let key = pixel_key(&im);
        let mut hits = self
            .profiles
            .iter()
            .filter(|(_, v)| v.as_deref() == Some(&key));
        if let Some((id, _)) = hits.next() {
            return Ok(if hits.next().is_some() {
                Match::Ambiguous
            } else {
                if self.full.values().any(|v| v == id) {
                    Match::Review(id)
                } else {
                    Match::Exact(id)
                }
            });
        }
        Ok(self.nearest(&Signature::from_image(&im)))
    }
    // Never silently apply a visual match to a document.
    fn nearest(&self, s: &Signature) -> Match<'_> {
        let mut scores: Vec<_> = self
            .refs
            .iter()
            .map(|(id, r)| (s.distance(r), id))
            .collect();
        scores.sort_by(|a, b| a.0.total_cmp(&b.0));
        match scores.first() {
            Some((best, id)) if *best <= 2.0 => {
                if scores.get(1).is_some_and(|(next, _)| next - best < 0.5) {
                    Match::Ambiguous
                } else {
                    Match::Review(id)
                }
            }
            _ => Match::Unknown,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sig(n: u8) -> Signature {
        Signature {
            aspect: 0.5,
            grid: vec![n; 32],
        }
    }
    #[test]
    fn review_only_and_ties() {
        let mut idx = Index::default();
        idx.refs.insert("a".into(), sig(20));
        assert_eq!(idx.nearest(&sig(21)), Match::Review("a"));
        assert_eq!(idx.nearest(&sig(30)), Match::Unknown);
        idx.refs.insert("b".into(), sig(22));
        assert_eq!(idx.nearest(&sig(21)), Match::Ambiguous);
    }
    #[test]
    fn checksum_precedes_pixel_match() {
        let im = DynamicImage::new_rgb8(20, 30);
        let mut buf = std::io::Cursor::new(Vec::new());
        im.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        let data = buf.into_inner();
        let mut idx = Index::default();
        for id in ["a", "b"] {
            idx.register(id.into(), Some(pixel_key(&im)));
        }
        assert_eq!(idx.lookup(&data).unwrap(), Match::Ambiguous);
        let id = hash(&data);
        idx.register(id.clone(), None);
        assert_eq!(idx.lookup(&data).unwrap(), Match::Exact(&id));
    }
    #[test]
    fn localized_difference() {
        let mut a = Signature {
            aspect: 0.5,
            grid: vec![0; 96 * 192],
        };
        let b = Signature {
            aspect: 0.5,
            grid: a.grid.clone(),
        };
        a.grid[96..108].fill(3);
        assert!(a.distance(&b).is_infinite());
    }
    #[test]
    fn pixel_identity_survives_reencoding_but_rejects_local_edits() {
        let mut im = DynamicImage::new_rgba8(384, 384);
        let encode = |img: &DynamicImage| {
            let mut buf = std::io::Cursor::new(Vec::new());
            img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
            buf.into_inner()
        };
        let mut idx = Index::default();
        idx.register("source".into(), Some(pixel_key(&im)));
        idx.load_pixels(BTreeMap::from([(rgba_key(&im), "source".into())]));
        assert_eq!(idx.lookup(&encode(&im)).unwrap(), Match::Exact("source"));
        im.as_mut_rgba8().unwrap().get_pixel_mut(0, 0).0 = [255; 4];
        assert_eq!(idx.lookup(&encode(&im)).unwrap(), Match::Review("source"));
    }
    #[test]
    fn invalid_input() {
        let idx = Index::default();
        assert!(idx.lookup(b"invalid").is_err());
    }
}
